// Planner repositories: projects, tasks, blocks, day plans. Explicit owner filters on every query.
import type { BlockCreate, BlockUpdate, LocalDate, ProjectUpdate, TaskCreate, TaskUpdate } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";

const { projects, tasks, planBlocks, dayPlans } = schema;
export type ProjectRow = typeof projects.$inferSelect;
export type TaskRow = typeof tasks.$inferSelect;
export type BlockRow = typeof planBlocks.$inferSelect;
export type DayPlanRow = typeof dayPlans.$inferSelect;

// ---- Projects ------------------------------------------------------------------

export async function listProjects(tx: Tx, ownerId: string, opts: { includeArchived?: boolean } = {}): Promise<ProjectRow[]> {
  const conditions = [eq(projects.ownerId, ownerId)];
  if (!opts.includeArchived) conditions.push(isNull(projects.archivedAt));
  return tx
    .select()
    .from(projects)
    .where(and(...conditions))
    .orderBy(asc(projects.sortOrder), asc(projects.createdAt));
}

export async function getProject(tx: Tx, ownerId: string, id: string): Promise<ProjectRow | null> {
  const [row] = await tx
    .select()
    .from(projects)
    .where(and(eq(projects.ownerId, ownerId), eq(projects.id, id)));
  return row ?? null;
}

export async function createProject(tx: Tx, ownerId: string, name: string): Promise<ProjectRow> {
  const [row] = await tx.insert(projects).values({ ownerId, name }).returning();
  return row!;
}

export async function updateProject(tx: Tx, ownerId: string, id: string, patch: ProjectUpdate): Promise<ProjectRow | null> {
  const [row] = await tx
    .update(projects)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      ...(patch.archived !== undefined ? { archivedAt: patch.archived ? sql`now()` : null } : {}),
      updatedAt: sql`now()`,
    })
    .where(and(eq(projects.ownerId, ownerId), eq(projects.id, id)))
    .returning();
  return row ?? null;
}

/** Open/done task counts per project (soft-deleted tasks excluded). */
export async function taskCountsByProject(tx: Tx, ownerId: string): Promise<Map<string, { open: number; done: number }>> {
  const rows = await tx
    .select({ projectId: tasks.projectId, status: tasks.status, n: sql<number>`count(*)::int` })
    .from(tasks)
    .where(and(eq(tasks.ownerId, ownerId), isNull(tasks.deletedAt)))
    .groupBy(tasks.projectId, tasks.status);
  const out = new Map<string, { open: number; done: number }>();
  for (const r of rows) {
    if (!r.projectId) continue;
    const c = out.get(r.projectId) ?? { open: 0, done: 0 };
    if (r.status === "open") c.open += r.n;
    else if (r.status === "done") c.done += r.n;
    out.set(r.projectId, c);
  }
  return out;
}

// ---- Tasks ---------------------------------------------------------------------

export interface TaskFilter {
  status?: TaskRow["status"];
  projectId?: string | null;
  habitId?: string;
  includeDeleted?: boolean;
}

export async function listTasks(tx: Tx, ownerId: string, f: TaskFilter = {}): Promise<TaskRow[]> {
  const conditions = [eq(tasks.ownerId, ownerId)];
  if (!f.includeDeleted) conditions.push(isNull(tasks.deletedAt));
  if (f.status) conditions.push(eq(tasks.status, f.status));
  if (f.projectId !== undefined) conditions.push(f.projectId === null ? isNull(tasks.projectId) : eq(tasks.projectId, f.projectId));
  if (f.habitId) conditions.push(eq(tasks.habitId, f.habitId));
  return tx
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(asc(tasks.sortOrder), asc(tasks.createdAt));
}

export async function getTask(tx: Tx, ownerId: string, id: string): Promise<TaskRow | null> {
  const [row] = await tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, id)));
  return row ?? null;
}

export async function getTasksByIds(tx: Tx, ownerId: string, ids: string[]): Promise<Map<string, TaskRow>> {
  const out = new Map<string, TaskRow>();
  if (ids.length === 0) return out;
  const rows = await tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.ownerId, ownerId), inArray(tasks.id, ids)));
  for (const r of rows) out.set(r.id, r);
  return out;
}

export async function createTask(tx: Tx, ownerId: string, input: TaskCreate): Promise<TaskRow> {
  const [row] = await tx
    .insert(tasks)
    .values({
      ownerId,
      title: input.title,
      notes: input.notes ?? null,
      projectId: input.projectId ?? null,
      dueDate: input.dueDate ?? null,
      habitId: input.habitId ?? null,
      noteId: input.noteId ?? null,
      sortOrder: input.sortOrder ?? 0,
    })
    .returning();
  return row!;
}

/** `at` is the application clock: business timestamps follow it, not the database clock. */
export async function updateTask(tx: Tx, ownerId: string, id: string, patch: TaskUpdate, at: Date): Promise<TaskRow | null> {
  const statusPatch =
    patch.status === undefined ? {} : patch.status === "done" ? { status: "done" as const, completedAt: at } : { status: patch.status, completedAt: null };
  const [row] = await tx
    .update(tasks)
    .set({
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
      ...(patch.projectId !== undefined ? { projectId: patch.projectId } : {}),
      ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
      ...(patch.habitId !== undefined ? { habitId: patch.habitId } : {}),
      ...(patch.noteId !== undefined ? { noteId: patch.noteId } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      ...statusPatch,
      updatedAt: sql`now()`,
    })
    .where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, id), isNull(tasks.deletedAt)))
    .returning();
  return row ?? null;
}

export async function deleteTask(tx: Tx, ownerId: string, id: string): Promise<TaskRow | null> {
  const [row] = await tx
    .update(tasks)
    .set({ deletedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(eq(tasks.ownerId, ownerId), eq(tasks.id, id), isNull(tasks.deletedAt)))
    .returning();
  if (row) return row;
  return getTask(tx, ownerId, id);
}

// ---- Blocks --------------------------------------------------------------------

export async function listBlocks(tx: Tx, ownerId: string, range: { from: LocalDate; to: LocalDate }): Promise<BlockRow[]> {
  return tx
    .select()
    .from(planBlocks)
    .where(and(eq(planBlocks.ownerId, ownerId), isNull(planBlocks.deletedAt), gte(planBlocks.localDate, range.from), lte(planBlocks.localDate, range.to)))
    .orderBy(asc(planBlocks.localDate), asc(planBlocks.startMinute), asc(planBlocks.id));
}

export async function getBlock(tx: Tx, ownerId: string, id: string): Promise<BlockRow | null> {
  const [row] = await tx
    .select()
    .from(planBlocks)
    .where(and(eq(planBlocks.ownerId, ownerId), eq(planBlocks.id, id)));
  return row ?? null;
}

export async function createBlock(tx: Tx, ownerId: string, input: BlockCreate): Promise<BlockRow> {
  const [row] = await tx
    .insert(planBlocks)
    .values({
      ownerId,
      localDate: input.localDate,
      startMinute: input.startMinute,
      durationMin: input.durationMin,
      title: input.title,
      taskId: input.taskId ?? null,
      habitId: input.habitId ?? null,
      note: input.note ?? null,
    })
    .returning();
  return row!;
}

export async function updateBlock(tx: Tx, ownerId: string, id: string, patch: BlockUpdate, at: Date): Promise<BlockRow | null> {
  const statusPatch =
    patch.status === undefined
      ? {}
      : patch.status === "started"
        ? { status: "started" as const, startedAt: at, completedAt: null }
        : patch.status === "done" || patch.status === "skipped"
          ? { status: patch.status, completedAt: at }
          : { status: "planned" as const, startedAt: null, completedAt: null };
  const [row] = await tx
    .update(planBlocks)
    .set({
      ...(patch.localDate !== undefined ? { localDate: patch.localDate } : {}),
      ...(patch.startMinute !== undefined ? { startMinute: patch.startMinute } : {}),
      ...(patch.durationMin !== undefined ? { durationMin: patch.durationMin } : {}),
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.taskId !== undefined ? { taskId: patch.taskId } : {}),
      ...(patch.habitId !== undefined ? { habitId: patch.habitId } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...statusPatch,
      updatedAt: sql`now()`,
    })
    .where(and(eq(planBlocks.ownerId, ownerId), eq(planBlocks.id, id), isNull(planBlocks.deletedAt)))
    .returning();
  return row ?? null;
}

export async function deleteBlock(tx: Tx, ownerId: string, id: string): Promise<BlockRow | null> {
  const [row] = await tx
    .update(planBlocks)
    .set({ deletedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(eq(planBlocks.ownerId, ownerId), eq(planBlocks.id, id), isNull(planBlocks.deletedAt)))
    .returning();
  if (row) return row;
  return getBlock(tx, ownerId, id);
}

// ---- Day plans -----------------------------------------------------------------

export async function getDayPlan(tx: Tx, ownerId: string, date: LocalDate): Promise<DayPlanRow | null> {
  const [row] = await tx
    .select()
    .from(dayPlans)
    .where(and(eq(dayPlans.ownerId, ownerId), eq(dayPlans.localDate, date)));
  return row ?? null;
}

/** Sets (or replaces) the single Main Commitment of a day. */
export async function setDayPlanMain(tx: Tx, ownerId: string, date: LocalDate, main: { taskId?: string; text?: string }): Promise<DayPlanRow> {
  const values = { mainTaskId: main.taskId ?? null, mainText: main.text ?? null, completedAt: null, updatedAt: sql`now()` };
  const [row] = await tx
    .insert(dayPlans)
    .values({ ownerId, localDate: date, ...values })
    .onConflictDoUpdate({ target: [dayPlans.ownerId, dayPlans.localDate], set: values })
    .returning();
  return row!;
}

export async function clearDayPlanMain(tx: Tx, ownerId: string, date: LocalDate): Promise<DayPlanRow | null> {
  const [row] = await tx
    .update(dayPlans)
    .set({ mainTaskId: null, mainText: null, completedAt: null, updatedAt: sql`now()` })
    .where(and(eq(dayPlans.ownerId, ownerId), eq(dayPlans.localDate, date)))
    .returning();
  return row ?? null;
}

export async function setDayPlanCompleted(tx: Tx, ownerId: string, date: LocalDate, completed: boolean, at: Date): Promise<DayPlanRow | null> {
  const [row] = await tx
    .update(dayPlans)
    .set({ completedAt: completed ? at : null, updatedAt: sql`now()` })
    .where(and(eq(dayPlans.ownerId, ownerId), eq(dayPlans.localDate, date)))
    .returning();
  return row ?? null;
}

/** "Close the day" / reopen. Creates the day's row when needed; closing never touches habits, tasks or blocks. */
export async function setDayPlanClosed(tx: Tx, ownerId: string, date: LocalDate, closed: boolean, at: Date): Promise<DayPlanRow> {
  const set = { closedAt: closed ? at : null, updatedAt: sql`now()` };
  const [row] = await tx
    .insert(dayPlans)
    .values({ ownerId, localDate: date, ...set })
    .onConflictDoUpdate({ target: [dayPlans.ownerId, dayPlans.localDate], set })
    .returning();
  return row!;
}

/** The one rule flagged as hard today; null clears the flag. */
export async function setDayPlanHardHabit(tx: Tx, ownerId: string, date: LocalDate, habitId: string | null): Promise<DayPlanRow> {
  const set = { hardHabitId: habitId, updatedAt: sql`now()` };
  const [row] = await tx
    .insert(dayPlans)
    .values({ ownerId, localDate: date, ...set })
    .onConflictDoUpdate({ target: [dayPlans.ownerId, dayPlans.localDate], set })
    .returning();
  return row!;
}

export async function listDayPlans(tx: Tx, ownerId: string): Promise<DayPlanRow[]> {
  return tx.select().from(dayPlans).where(eq(dayPlans.ownerId, ownerId)).orderBy(asc(dayPlans.localDate));
}

export async function listAllBlocks(tx: Tx, ownerId: string): Promise<BlockRow[]> {
  return tx.select().from(planBlocks).where(eq(planBlocks.ownerId, ownerId)).orderBy(asc(planBlocks.localDate), asc(planBlocks.startMinute));
}

export async function deleteAllPlanner(tx: Tx, ownerId: string): Promise<{ blocks: number; dayPlans: number; tasks: number; projects: number }> {
  const b = await tx.delete(planBlocks).where(eq(planBlocks.ownerId, ownerId)).returning({ id: planBlocks.id });
  const d = await tx.delete(dayPlans).where(eq(dayPlans.ownerId, ownerId)).returning({ id: dayPlans.localDate });
  const t = await tx.delete(tasks).where(eq(tasks.ownerId, ownerId)).returning({ id: tasks.id });
  const p = await tx.delete(projects).where(eq(projects.ownerId, ownerId)).returning({ id: projects.id });
  return { blocks: b.length, dayPlans: d.length, tasks: t.length, projects: p.length };
}
