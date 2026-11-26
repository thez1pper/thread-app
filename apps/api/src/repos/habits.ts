// Repository functions filter by owner explicitly even though RLS already scopes every query.
import type { HabitRule, HabitUpdate, LocalDate } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

const { habits, habitRuleVersions } = schema;
export type HabitRow = typeof habits.$inferSelect;
export type RuleVersionRow = typeof habitRuleVersions.$inferSelect;

export async function listHabits(tx: Tx, ownerId: string, opts: { includeArchived?: boolean } = {}): Promise<HabitRow[]> {
  const conditions = [eq(habits.ownerId, ownerId)];
  if (!opts.includeArchived) conditions.push(isNull(habits.archivedAt));
  return tx
    .select()
    .from(habits)
    .where(and(...conditions))
    .orderBy(asc(habits.sortOrder), asc(habits.createdAt));
}

export async function getHabit(tx: Tx, ownerId: string, id: string): Promise<HabitRow | null> {
  const [row] = await tx
    .select()
    .from(habits)
    .where(and(eq(habits.ownerId, ownerId), eq(habits.id, id)));
  return row ?? null;
}

export async function createHabit(
  tx: Tx,
  ownerId: string,
  input: {
    name: string;
    rule: HabitRule;
    isPrivate: boolean;
    displayLabel: string | null;
    reason: string | null;
    alternatives: string[];
    sourceNoteId: string | null;
    linkedTaskId: string | null;
    effectiveFrom: LocalDate;
  },
): Promise<{ habit: HabitRow; version: RuleVersionRow }> {
  const [habit] = await tx
    .insert(habits)
    .values({
      ownerId,
      kind: input.rule.kind,
      name: input.name,
      isPrivate: input.isPrivate,
      displayLabel: input.displayLabel,
      reason: input.reason,
      alternatives: input.alternatives,
      sourceNoteId: input.sourceNoteId,
      linkedTaskId: input.linkedTaskId,
    })
    .returning();
  const [version] = await tx
    .insert(habitRuleVersions)
    .values({ ownerId, habitId: habit!.id, version: 1, effectiveFrom: input.effectiveFrom, rule: input.rule })
    .returning();
  return { habit: habit!, version: version! };
}

export async function updateHabit(tx: Tx, ownerId: string, id: string, patch: HabitUpdate): Promise<HabitRow | null> {
  const [row] = await tx
    .update(habits)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      ...(patch.isPrivate !== undefined ? { isPrivate: patch.isPrivate } : {}),
      ...(patch.displayLabel !== undefined ? { displayLabel: patch.displayLabel } : {}),
      ...(patch.reason !== undefined ? { reason: patch.reason } : {}),
      ...(patch.alternatives !== undefined ? { alternatives: patch.alternatives } : {}),
      ...(patch.sourceNoteId !== undefined ? { sourceNoteId: patch.sourceNoteId } : {}),
      ...(patch.linkedTaskId !== undefined ? { linkedTaskId: patch.linkedTaskId } : {}),
      ...(patch.archived !== undefined ? { archivedAt: patch.archived ? sql`now()` : null } : {}),
      updatedAt: sql`now()`,
    })
    .where(and(eq(habits.ownerId, ownerId), eq(habits.id, id)))
    .returning();
  return row ?? null;
}

export async function listRuleVersions(tx: Tx, ownerId: string, habitId: string): Promise<RuleVersionRow[]> {
  return tx
    .select()
    .from(habitRuleVersions)
    .where(and(eq(habitRuleVersions.ownerId, ownerId), eq(habitRuleVersions.habitId, habitId)))
    .orderBy(asc(habitRuleVersions.version));
}

export async function listRuleVersionsForHabits(tx: Tx, ownerId: string, habitIds: string[]): Promise<Map<string, RuleVersionRow[]>> {
  const out = new Map<string, RuleVersionRow[]>();
  if (habitIds.length === 0) return out;
  const rows = await tx
    .select()
    .from(habitRuleVersions)
    .where(and(eq(habitRuleVersions.ownerId, ownerId), inArray(habitRuleVersions.habitId, habitIds)))
    .orderBy(asc(habitRuleVersions.habitId), asc(habitRuleVersions.version));
  for (const r of rows) out.set(r.habitId, [...(out.get(r.habitId) ?? []), r]);
  return out;
}

export async function latestRuleVersion(tx: Tx, ownerId: string, habitId: string): Promise<RuleVersionRow | null> {
  const [row] = await tx
    .select()
    .from(habitRuleVersions)
    .where(and(eq(habitRuleVersions.ownerId, ownerId), eq(habitRuleVersions.habitId, habitId)))
    .orderBy(desc(habitRuleVersions.version))
    .limit(1);
  return row ?? null;
}

export async function addRuleVersion(
  tx: Tx,
  ownerId: string,
  habitId: string,
  input: { rule: HabitRule; effectiveFrom: LocalDate },
): Promise<RuleVersionRow> {
  const latest = await latestRuleVersion(tx, ownerId, habitId);
  const version = (latest?.version ?? 0) + 1;
  const [row] = await tx
    .insert(habitRuleVersions)
    .values({ ownerId, habitId, version, effectiveFrom: input.effectiveFrom, rule: input.rule })
    .returning();
  return row!;
}

export async function deleteAllHabits(tx: Tx, ownerId: string): Promise<number> {
  const rows = await tx.delete(habits).where(eq(habits.ownerId, ownerId)).returning({ id: habits.id });
  return rows.length;
}

/** Permanent deletion of one habit; check-ins, revisions, urges, resets and pauses cascade, links from notes/tasks/blocks are cleared by the database. */
export async function deleteHabit(tx: Tx, ownerId: string, id: string): Promise<HabitRow | null> {
  const [row] = await tx
    .delete(habits)
    .where(and(eq(habits.ownerId, ownerId), eq(habits.id, id)))
    .returning();
  return row ?? null;
}
