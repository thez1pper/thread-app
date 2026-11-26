// Pauses (illness, travel). The engine treats paused days as unscheduled; the rows stay visible on the
// habit page and in the export, so a repaired record is always a labelled one.
import type { LocalDate } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { and, asc, eq, inArray, sql } from "drizzle-orm";

const { habitPauses, habits } = schema;
export type PauseRow = typeof habitPauses.$inferSelect;

export async function listPauses(tx: Tx, ownerId: string, habitId: string): Promise<PauseRow[]> {
  return tx
    .select()
    .from(habitPauses)
    .where(and(eq(habitPauses.ownerId, ownerId), eq(habitPauses.habitId, habitId)))
    .orderBy(asc(habitPauses.fromDate), asc(habitPauses.createdAt));
}

export async function listPausesForHabits(tx: Tx, ownerId: string, habitIds: string[]): Promise<Map<string, PauseRow[]>> {
  const out = new Map<string, PauseRow[]>();
  if (habitIds.length === 0) return out;
  const rows = await tx
    .select()
    .from(habitPauses)
    .where(and(eq(habitPauses.ownerId, ownerId), inArray(habitPauses.habitId, habitIds)))
    .orderBy(asc(habitPauses.fromDate), asc(habitPauses.createdAt));
  for (const row of rows) {
    const list = out.get(row.habitId);
    if (list) list.push(row);
    else out.set(row.habitId, [row]);
  }
  return out;
}

export async function listAllPauses(tx: Tx, ownerId: string): Promise<PauseRow[]> {
  return tx.select().from(habitPauses).where(eq(habitPauses.ownerId, ownerId)).orderBy(asc(habitPauses.fromDate), asc(habitPauses.createdAt));
}

export async function getPause(tx: Tx, ownerId: string, id: string): Promise<PauseRow | null> {
  const [row] = await tx
    .select()
    .from(habitPauses)
    .where(and(eq(habitPauses.ownerId, ownerId), eq(habitPauses.id, id)));
  return row ?? null;
}

export async function createPause(tx: Tx, ownerId: string, input: { habitId: string; from: LocalDate; to: LocalDate; reason: string | null }): Promise<PauseRow> {
  const [row] = await tx
    .insert(habitPauses)
    .values({ ownerId, habitId: input.habitId, fromDate: input.from, toDate: input.to, reason: input.reason })
    .returning();
  return row!;
}

export async function updatePauseEnd(tx: Tx, ownerId: string, id: string, to: LocalDate): Promise<PauseRow | null> {
  const [row] = await tx
    .update(habitPauses)
    .set({ toDate: to, updatedAt: sql`now()` })
    .where(and(eq(habitPauses.ownerId, ownerId), eq(habitPauses.id, id)))
    .returning();
  return row ?? null;
}

export async function deletePause(tx: Tx, ownerId: string, id: string): Promise<PauseRow | null> {
  const [row] = await tx
    .delete(habitPauses)
    .where(and(eq(habitPauses.ownerId, ownerId), eq(habitPauses.id, id)))
    .returning();
  return row ?? null;
}

/** The first existing pause that overlaps [from, to], ignoring `exceptId`. */
export function overlapping(rows: PauseRow[], from: LocalDate, to: LocalDate, exceptId?: string): PauseRow | null {
  return rows.find((r) => r.id !== exceptId && r.fromDate <= to && from <= r.toDate) ?? null;
}

/** A pause change is a habit change for the sync feed and for other devices' caches. */
export async function touchHabit(tx: Tx, ownerId: string, habitId: string): Promise<void> {
  await tx
    .update(habits)
    .set({ updatedAt: sql`now()` })
    .where(and(eq(habits.ownerId, ownerId), eq(habits.id, habitId)));
}
