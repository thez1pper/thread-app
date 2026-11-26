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

export async function listConflicts(tx: Tx, ownerId: string): Promise<NoteConflictRow[]> {
  return tx.select().from(noteConflicts).where(eq(noteConflicts.ownerId, ownerId)).orderBy(asc(noteConflicts.createdAt));
}

export async function deleteAllNotes(tx: Tx, ownerId: string): Promise<{ notes: number; noteConflicts: number }> {
  const conflicts = await tx.delete(noteConflicts).where(eq(noteConflicts.ownerId, ownerId)).returning({ id: noteConflicts.id });
  const rows = await tx.delete(notes).where(eq(notes.ownerId, ownerId)).returning({ id: notes.id });
  return { notes: rows.length, noteConflicts: conflicts.length };
}
