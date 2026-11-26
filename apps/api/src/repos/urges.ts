// Urge logs live next to, never inside, the streak data. Repository functions filter by owner explicitly.
import type { LocalDate } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { and, asc, eq, gte, isNull, sql } from "drizzle-orm";

const { urgeLogs } = schema;
export type UrgeRow = typeof urgeLogs.$inferSelect;

export interface NewUrge {
  habitId: string;
  clientEntryId: string;
  localDate: LocalDate;
  note: string | null;
  viaReset: boolean;
  loggedAt: Date;
}

export type CreateUrgeResult = { kind: "created"; row: UrgeRow } | { kind: "existing"; row: UrgeRow };

export async function createUrge(tx: Tx, ownerId: string, input: NewUrge): Promise<CreateUrgeResult> {
  const [row] = await tx
    .insert(urgeLogs)
    .values({ ownerId, ...input })
    .onConflictDoNothing({ target: [urgeLogs.ownerId, urgeLogs.clientEntryId] })
    .returning();
  if (row) return { kind: "created", row };
  const [existing] = await tx
    .select()
    .from(urgeLogs)
    .where(and(eq(urgeLogs.ownerId, ownerId), eq(urgeLogs.clientEntryId, input.clientEntryId)));
  if (!existing) throw new Error("urge vanished after conflict");
  return { kind: "existing", row: existing };
}

export async function getUrge(tx: Tx, ownerId: string, id: string): Promise<UrgeRow | null> {
  const [row] = await tx
    .select()
    .from(urgeLogs)
    .where(and(eq(urgeLogs.ownerId, ownerId), eq(urgeLogs.id, id)));
  return row ?? null;
}

export async function listUrges(tx: Tx, ownerId: string, habitId: string, opts: { from?: LocalDate } = {}): Promise<UrgeRow[]> {
  const conditions = [eq(urgeLogs.ownerId, ownerId), eq(urgeLogs.habitId, habitId), isNull(urgeLogs.deletedAt)];
  if (opts.from) conditions.push(gte(urgeLogs.localDate, opts.from));
  return tx
    .select()
    .from(urgeLogs)
    .where(and(...conditions))
    .orderBy(asc(urgeLogs.localDate), asc(urgeLogs.loggedAt));
}

export async function listAllUrges(tx: Tx, ownerId: string): Promise<UrgeRow[]> {
  return tx.select().from(urgeLogs).where(eq(urgeLogs.ownerId, ownerId)).orderBy(asc(urgeLogs.loggedAt));
}

export async function deleteUrge(tx: Tx, ownerId: string, row: UrgeRow): Promise<UrgeRow> {
  if (row.deletedAt) return row;
  const [updated] = await tx
    .update(urgeLogs)
    .set({ deletedAt: sql`now()` })
    .where(and(eq(urgeLogs.ownerId, ownerId), eq(urgeLogs.id, row.id)))
    .returning();
  return updated!;
}
