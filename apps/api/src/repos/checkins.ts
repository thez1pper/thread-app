// Repository functions filter by owner explicitly even though RLS already scopes every query.
import type { EntryType, LocalDate } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

const { checkins, checkinRevisions } = schema;
export type CheckinRow = typeof checkins.$inferSelect;
export type CheckinRevisionRow = typeof checkinRevisions.$inferSelect;

export interface NewCheckin {
  habitId: string;
  clientEntryId: string;
  entryType: EntryType;
  localDate: LocalDate;
  value: number | null;
  note: string | null;
  nextAction: string | null;
  isLate: boolean;
  recordedAt: Date;
}

export type CreateResult = { kind: "created"; row: CheckinRow } | { kind: "existing"; row: CheckinRow };

/** Idempotent on (owner, client_entry_id): a retry returns the row the first request created. */
export async function createCheckin(tx: Tx, ownerId: string, input: NewCheckin): Promise<CreateResult> {
  const [row] = await tx
    .insert(checkins)
    .values({ ownerId, ...input })
    .onConflictDoNothing({ target: [checkins.ownerId, checkins.clientEntryId] })
    .returning();
  if (row) return { kind: "created", row };
  const [existing] = await tx
    .select()
    .from(checkins)
    .where(and(eq(checkins.ownerId, ownerId), eq(checkins.clientEntryId, input.clientEntryId)));
  if (!existing) throw new Error("checkin vanished after conflict");
  return { kind: "existing", row: existing };
}

export async function getCheckin(tx: Tx, ownerId: string, id: string): Promise<CheckinRow | null> {
  const [row] = await tx
    .select()
    .from(checkins)
    .where(and(eq(checkins.ownerId, ownerId), eq(checkins.id, id)));
  return row ?? null;
}

export async function listCheckins(tx: Tx, ownerId: string, habitId: string, opts: { includeDeleted?: boolean } = {}): Promise<CheckinRow[]> {
  const conditions = [eq(checkins.ownerId, ownerId), eq(checkins.habitId, habitId)];
  if (!opts.includeDeleted) conditions.push(isNull(checkins.deletedAt));
  return tx
    .select()
    .from(checkins)
    .where(and(...conditions))
    .orderBy(asc(checkins.localDate), asc(checkins.recordedAt));
}

export async function listCheckinsForHabits(tx: Tx, ownerId: string, habitIds: string[]): Promise<Map<string, CheckinRow[]>> {
  const out = new Map<string, CheckinRow[]>();
  if (habitIds.length === 0) return out;
  const rows = await tx
    .select()
    .from(checkins)
    .where(and(eq(checkins.ownerId, ownerId), inArray(checkins.habitId, habitIds), isNull(checkins.deletedAt)))
    .orderBy(asc(checkins.localDate), asc(checkins.recordedAt));
  for (const r of rows) out.set(r.habitId, [...(out.get(r.habitId) ?? []), r]);
  return out;
}

export async function listAllCheckins(tx: Tx, ownerId: string): Promise<CheckinRow[]> {
  return tx.select().from(checkins).where(eq(checkins.ownerId, ownerId)).orderBy(asc(checkins.localDate), asc(checkins.recordedAt));
}

export async function listRevisions(tx: Tx, ownerId: string, checkinId: string): Promise<CheckinRevisionRow[]> {
  return tx
    .select()
    .from(checkinRevisions)
    .where(and(eq(checkinRevisions.ownerId, ownerId), eq(checkinRevisions.checkinId, checkinId)))
    .orderBy(asc(checkinRevisions.replacedAt));
}

export async function listAllRevisions(tx: Tx, ownerId: string): Promise<CheckinRevisionRow[]> {
  return tx.select().from(checkinRevisions).where(eq(checkinRevisions.ownerId, ownerId)).orderBy(asc(checkinRevisions.replacedAt));
}

async function snapshot(tx: Tx, ownerId: string, row: CheckinRow, reason: string | null): Promise<void> {
  await tx.insert(checkinRevisions).values({
    ownerId,
    checkinId: row.id,
    entryType: row.entryType,
    localDate: row.localDate,
    value: row.value,
    note: row.note,
    nextAction: row.nextAction,
    reason,
  });
}

export interface CheckinPatch {
  entryType?: EntryType;
  localDate?: LocalDate;
  value?: number | null;
  note?: string | null;
  nextAction?: string | null;
  isLate?: boolean;
}

/** Corrections keep the previous values as a revision and mark the entry as edited. */
export async function correctCheckin(tx: Tx, ownerId: string, row: CheckinRow, patch: CheckinPatch, reason: string | null): Promise<CheckinRow> {
  await snapshot(tx, ownerId, row, reason);
  const [updated] = await tx
    .update(checkins)
    .set({
      ...(patch.entryType !== undefined ? { entryType: patch.entryType } : {}),
      ...(patch.localDate !== undefined ? { localDate: patch.localDate } : {}),
      ...(patch.value !== undefined ? { value: patch.value } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.nextAction !== undefined ? { nextAction: patch.nextAction } : {}),
      ...(patch.isLate !== undefined ? { isLate: patch.isLate } : {}),
      editedAt: sql`now()`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(checkins.ownerId, ownerId), eq(checkins.id, row.id)))
    .returning();
  return updated!;
}

/** Completes a recent entry with note / next action. No revision, no edited flag: this is part of the check-in. */
export async function reflectCheckin(tx: Tx, ownerId: string, row: CheckinRow, patch: { note?: string | null; nextAction?: string | null }): Promise<CheckinRow> {
  const [updated] = await tx
    .update(checkins)
    .set({
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.nextAction !== undefined ? { nextAction: patch.nextAction } : {}),
      updatedAt: sql`now()`,
    })
    .where(and(eq(checkins.ownerId, ownerId), eq(checkins.id, row.id)))
    .returning();
  return updated!;
}

/** Soft delete; the previous values are kept as a revision. Deleting twice is a no-op. */
export async function deleteCheckin(tx: Tx, ownerId: string, row: CheckinRow, reason: string | null): Promise<CheckinRow> {
  if (row.deletedAt) return row;
  await snapshot(tx, ownerId, row, reason);
  const [updated] = await tx
    .update(checkins)
    .set({ deletedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(eq(checkins.ownerId, ownerId), eq(checkins.id, row.id)))
    .returning();
  return updated!;
}
