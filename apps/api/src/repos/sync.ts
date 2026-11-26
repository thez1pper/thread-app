// Change feed: ids changed since a cursor, per collection. A 5-second overlap covers transactions that
// committed after a concurrent read took its cursor; clients de-duplicate by id anyway.
import { schema, type Tx } from "@thread/db";
import { and, eq, gt, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

const OVERLAP_MS = 5_000;

export async function changesSince(tx: Tx, ownerId: string, since: Date | null): Promise<Record<string, string[]>> {
  const cursor = since ? new Date(since.getTime() - OVERLAP_MS) : null;
  const after = (col: AnyPgColumn): SQL => (cursor ? gt(col, cursor) : sql`true`);
  const afterAny = (...cols: AnyPgColumn[]): SQL => (cursor ? (or(...cols.map((c) => gt(c, cursor))) ?? sql`true`) : sql`true`);

  const [notes, habits, checkins, tasks, blocks, dayPlans, projects, urges, resets, settings] = await Promise.all([
    tx
      .select({ id: schema.notes.id })
      .from(schema.notes)
      .where(and(eq(schema.notes.ownerId, ownerId), after(schema.notes.updatedAt))),
    tx
      .select({ id: schema.habits.id })
      .from(schema.habits)
      .where(and(eq(schema.habits.ownerId, ownerId), after(schema.habits.updatedAt))),
    tx
      .select({ id: schema.checkins.id, habitId: schema.checkins.habitId })
      .from(schema.checkins)
      .where(and(eq(schema.checkins.ownerId, ownerId), after(schema.checkins.updatedAt))),
    tx
      .select({ id: schema.tasks.id })
      .from(schema.tasks)
      .where(and(eq(schema.tasks.ownerId, ownerId), after(schema.tasks.updatedAt))),
    tx
      .select({ id: schema.planBlocks.id })
      .from(schema.planBlocks)
      .where(and(eq(schema.planBlocks.ownerId, ownerId), after(schema.planBlocks.updatedAt))),
    tx
      .select({ id: schema.dayPlans.localDate })
      .from(schema.dayPlans)
      .where(and(eq(schema.dayPlans.ownerId, ownerId), after(schema.dayPlans.updatedAt))),
    tx
      .select({ id: schema.projects.id })
      .from(schema.projects)
      .where(and(eq(schema.projects.ownerId, ownerId), after(schema.projects.updatedAt))),
    tx
      .select({ id: schema.urgeLogs.id, habitId: schema.urgeLogs.habitId })
      .from(schema.urgeLogs)
      .where(and(eq(schema.urgeLogs.ownerId, ownerId), afterAny(schema.urgeLogs.loggedAt, schema.urgeLogs.deletedAt))),
    tx
      .select({ id: schema.resetSessions.id, habitId: schema.resetSessions.habitId })
      .from(schema.resetSessions)
      .where(and(eq(schema.resetSessions.ownerId, ownerId), afterAny(schema.resetSessions.startedAt, schema.resetSessions.endedAt))),
    tx
      .select({ id: schema.settings.ownerId })
      .from(schema.settings)
      .where(and(eq(schema.settings.ownerId, ownerId), after(schema.settings.updatedAt))),
  ]);

  // Habit-level changes also come from check-ins, urges and resets of that habit.
  const habitIds = new Set<string>(habits.map((r) => r.id));
  for (const r of [...checkins, ...urges, ...resets]) habitIds.add(r.habitId);

  return {
    notes: notes.map((r) => r.id),
    habits: [...habitIds],
    checkins: checkins.map((r) => r.id),
    tasks: tasks.map((r) => r.id),
    blocks: blocks.map((r) => r.id),
    dayPlans: dayPlans.map((r) => r.id),
    projects: projects.map((r) => r.id),
    settings: settings.map(() => "settings"),
  };
}
