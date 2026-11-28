// Repository functions filter by owner explicitly even though RLS already scopes every query.
import { schema, type Tx } from "@thread/db";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";

const { notes, noteConflicts } = schema;
export type NoteRow = typeof notes.$inferSelect;
export type NoteConflictRow = typeof noteConflicts.$inferSelect;

export interface ListOptions {
  since?: Date;
  includeDeleted?: boolean;
}

export async function listNotes(tx: Tx, ownerId: string, opts: ListOptions = {}): Promise<NoteRow[]> {
  const conditions = [eq(notes.ownerId, ownerId)];
  if (!opts.includeDeleted) conditions.push(isNull(notes.deletedAt));
  if (opts.since) conditions.push(gt(notes.updatedAt, opts.since));
  return tx
    .select()
    .from(notes)
    .where(and(...conditions))
    .orderBy(asc(notes.updatedAt), asc(notes.id));
}

export async function getNote(tx: Tx, ownerId: string, id: string, opts: { includeDeleted?: boolean } = {}): Promise<NoteRow | null> {
  const conditions = [eq(notes.ownerId, ownerId), eq(notes.id, id)];
  if (!opts.includeDeleted) conditions.push(isNull(notes.deletedAt));
  const [row] = await tx
    .select()
    .from(notes)
    .where(and(...conditions));
  return row ?? null;
}

export type CreateResult = { kind: "created"; row: NoteRow } | { kind: "existing"; row: NoteRow } | { kind: "id_unavailable" };

/** Idempotent when the client supplies the id: a retried create returns the existing row. */
export async function createNote(tx: Tx, ownerId: string, input: { id?: string; body: string }): Promise<CreateResult> {
  const [row] = await tx
    .insert(notes)
    .values({ ...(input.id ? { id: input.id } : {}), ownerId, body: input.body })
    .onConflictDoNothing({ target: notes.id })
    .returning();
  if (row) return { kind: "created", row };
  const existing = input.id ? await getNote(tx, ownerId, input.id, { includeDeleted: true }) : null;
  return existing ? { kind: "existing", row: existing } : { kind: "id_unavailable" };
}

export type UpdateResult = { kind: "ok"; row: NoteRow } | { kind: "not_found" } | { kind: "stale"; current: NoteRow };

/** Optimistic concurrency: only the revision the client saw can be replaced; a stale save is preserved as a conflict. */
export async function updateNote(tx: Tx, ownerId: string, id: string, body: string, ifMatch: number): Promise<UpdateResult> {
  const [row] = await tx
    .update(notes)
    .set({ body, revision: sql`${notes.revision} + 1`, updatedAt: sql`now()` })
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, id), eq(notes.revision, ifMatch), isNull(notes.deletedAt)))
    .returning();
  if (row) return { kind: "ok", row };
  const current = await getNote(tx, ownerId, id);
  if (!current) return { kind: "not_found" };
  await tx.insert(noteConflicts).values({ ownerId, noteId: id, baseRevision: ifMatch, body });
  return { kind: "stale", current };
}

/** Soft delete; deleting an already deleted note is a no-op success. */
export async function deleteNote(tx: Tx, ownerId: string, id: string): Promise<NoteRow | null> {
  const [row] = await tx
    .update(notes)
    .set({ deletedAt: sql`now()`, updatedAt: sql`now()`, revision: sql`${notes.revision} + 1` })
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, id), isNull(notes.deletedAt)))
    .returning();
  if (row) return row;
  return getNote(tx, ownerId, id, { includeDeleted: true });
}

/**
 * Undo of a delete (Phase C2): brings a soft-deleted note back. A journal note whose day meanwhile got a new
 * note returns as an ordinary note, so a day never has two journal notes.
 */
export async function restoreNote(tx: Tx, ownerId: string, id: string): Promise<NoteRow | null> {
  const [existing] = await tx
    .select()
    .from(notes)
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, id)));
  if (!existing || !existing.deletedAt) return null;
  const dayTaken = existing.dayDate ? (await findDayNote(tx, ownerId, existing.dayDate)) !== null : false;
  const [row] = await tx
    .update(notes)
    .set({ deletedAt: null, dayDate: dayTaken ? null : existing.dayDate, updatedAt: sql`now()`, revision: sql`${notes.revision} + 1` })
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, id)))
    .returning();
  return row ?? null;
}

export async function listConflicts(tx: Tx, ownerId: string): Promise<NoteConflictRow[]> {
  return tx.select().from(noteConflicts).where(eq(noteConflicts.ownerId, ownerId)).orderBy(asc(noteConflicts.createdAt));
}

export async function listNoteConflicts(tx: Tx, ownerId: string, noteId: string, opts: { includeResolved?: boolean } = {}): Promise<NoteConflictRow[]> {
  const conditions = [eq(noteConflicts.ownerId, ownerId), eq(noteConflicts.noteId, noteId)];
  if (!opts.includeResolved) conditions.push(isNull(noteConflicts.resolvedAt));
  return tx
    .select()
    .from(noteConflicts)
    .where(and(...conditions))
    .orderBy(asc(noteConflicts.createdAt));
}

export async function getNoteConflict(tx: Tx, ownerId: string, noteId: string, id: string): Promise<NoteConflictRow | null> {
  const [row] = await tx
    .select()
    .from(noteConflicts)
    .where(and(eq(noteConflicts.ownerId, ownerId), eq(noteConflicts.noteId, noteId), eq(noteConflicts.id, id)));
  return row ?? null;
}

export type ResolveResult = { kind: "kept"; note: NoteRow } | { kind: "restored"; note: NoteRow; supersededConflictId: string } | { kind: "not_found" };

/**
 * keep_current: the stored version is marked resolved (still exported, never deleted).
 * restore_conflict: the stored version becomes the note body (new revision); the version it replaces
 * is kept as a new conflict row, so nothing is ever lost.
 */
export async function resolveNoteConflict(tx: Tx, ownerId: string, noteId: string, conflictId: string, action: "keep_current" | "restore_conflict"): Promise<ResolveResult> {
  const conflict = await getNoteConflict(tx, ownerId, noteId, conflictId);
  const note = await getNote(tx, ownerId, noteId, { includeDeleted: true });
  if (!conflict || !note) return { kind: "not_found" };
  if (action === "keep_current") {
    await tx
      .update(noteConflicts)
      .set({ resolvedAt: sql`now()` })
      .where(and(eq(noteConflicts.ownerId, ownerId), eq(noteConflicts.id, conflictId)));
    return { kind: "kept", note };
  }
  const [superseded] = await tx
    .insert(noteConflicts)
    .values({ ownerId, noteId, baseRevision: note.revision, body: note.body, resolvedAt: sql`now()` })
    .returning({ id: noteConflicts.id });
  const [updated] = await tx
    .update(notes)
    .set({ body: conflict.body, revision: sql`${notes.revision} + 1`, updatedAt: sql`now()` })
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, noteId)))
    .returning();
  await tx
    .update(noteConflicts)
    .set({ resolvedAt: sql`now()` })
    .where(and(eq(noteConflicts.ownerId, ownerId), eq(noteConflicts.id, conflictId)));
  return { kind: "restored", note: updated!, supersededConflictId: superseded!.id };
}

export async function updateNoteMeta(tx: Tx, ownerId: string, id: string, patch: { habitId?: string | null; dayDate?: string | null }): Promise<NoteRow | null> {
  const [row] = await tx
    .update(notes)
    .set({
      ...(patch.habitId !== undefined ? { habitId: patch.habitId } : {}),
      ...(patch.dayDate !== undefined ? { dayDate: patch.dayDate } : {}),
      updatedAt: sql`now()`,
    })
    .where(and(eq(notes.ownerId, ownerId), eq(notes.id, id), isNull(notes.deletedAt)))
    .returning();
  return row ?? null;
}

/** The journal note of a planning day; created empty on first access. */
export async function ensureDayNote(tx: Tx, ownerId: string, date: string): Promise<{ row: NoteRow; created: boolean }> {
  const [existing] = await tx
    .select()
    .from(notes)
    .where(and(eq(notes.ownerId, ownerId), eq(notes.dayDate, date), isNull(notes.deletedAt)));
  if (existing) return { row: existing, created: false };
  const [row] = await tx.insert(notes).values({ ownerId, body: "", dayDate: date }).returning();
  return { row: row!, created: true };
}

export async function findDayNote(tx: Tx, ownerId: string, date: string): Promise<NoteRow | null> {
  const [row] = await tx
    .select()
    .from(notes)
    .where(and(eq(notes.ownerId, ownerId), eq(notes.dayDate, date), isNull(notes.deletedAt)));
  return row ?? null;
}

export async function listNotesForHabit(tx: Tx, ownerId: string, habitId: string): Promise<NoteRow[]> {
  return tx
    .select()
    .from(notes)
    .where(and(eq(notes.ownerId, ownerId), eq(notes.habitId, habitId), isNull(notes.deletedAt)))
    .orderBy(asc(notes.updatedAt));
}

export async function deleteAllNotes(tx: Tx, ownerId: string): Promise<{ notes: number; noteConflicts: number }> {
  const conflicts = await tx.delete(noteConflicts).where(eq(noteConflicts.ownerId, ownerId)).returning({ id: noteConflicts.id });
  const rows = await tx.delete(notes).where(eq(notes.ownerId, ownerId)).returning({ id: notes.id });
  return { notes: rows.length, noteConflicts: conflicts.length };
}
