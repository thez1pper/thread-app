// Reset sessions ("Need a reset?"). Starting or ending one never touches check-ins or streaks.
import type { LocalDate, ResetOutcome } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

const { resetSessions } = schema;
export type ResetRow = typeof resetSessions.$inferSelect;

export async function getActiveReset(tx: Tx, ownerId: string, habitId: string): Promise<ResetRow | null> {
  const [row] = await tx
    .select()
    .from(resetSessions)
    .where(and(eq(resetSessions.ownerId, ownerId), eq(resetSessions.habitId, habitId), isNull(resetSessions.endedAt)));
  return row ?? null;
}

export async function listActiveResets(tx: Tx, ownerId: string): Promise<ResetRow[]> {
  return tx
    .select()
    .from(resetSessions)
    .where(and(eq(resetSessions.ownerId, ownerId), isNull(resetSessions.endedAt)))
    .orderBy(asc(resetSessions.startedAt));
}

export async function getReset(tx: Tx, ownerId: string, id: string): Promise<ResetRow | null> {
  const [row] = await tx
    .select()
    .from(resetSessions)
    .where(and(eq(resetSessions.ownerId, ownerId), eq(resetSessions.id, id)));
  return row ?? null;
}

/** Returns the existing active session instead of starting a second one. */
export async function startReset(
  tx: Tx,
  ownerId: string,
  input: { habitId: string; localDate: LocalDate; chosenAction: string | null; startedAt: Date },
): Promise<{ row: ResetRow; created: boolean }> {
  const active = await getActiveReset(tx, ownerId, input.habitId);
  if (active) return { row: active, created: false };
  const [row] = await tx.insert(resetSessions).values({ ownerId, ...input }).returning();
  return { row: row!, created: true };
}

export type EndResetResult = { kind: "ended"; row: ResetRow } | { kind: "already_ended"; row: ResetRow } | { kind: "not_found" };

export async function endReset(tx: Tx, ownerId: string, id: string, outcome: ResetOutcome): Promise<EndResetResult> {
  const [row] = await tx
    .update(resetSessions)
    .set({ endedAt: sql`now()`, outcome })
    .where(and(eq(resetSessions.ownerId, ownerId), eq(resetSessions.id, id), isNull(resetSessions.endedAt)))
    .returning();
  if (row) return { kind: "ended", row };
  const existing = await getReset(tx, ownerId, id);
  return existing ? { kind: "already_ended", row: existing } : { kind: "not_found" };
}

export async function listAllResets(tx: Tx, ownerId: string): Promise<ResetRow[]> {
  return tx.select().from(resetSessions).where(eq(resetSessions.ownerId, ownerId)).orderBy(asc(resetSessions.startedAt));
}
