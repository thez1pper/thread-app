// Planner DTO assembly and reference validation (every referenced id must belong to the owner).
import type { BlockDto, BlockHabitRef, DayPlanDto, ProjectDto, TaskDto } from "@thread/core";
import type { Tx } from "@thread/db";
import { ApiHttpError } from "../lib/errors.js";
import { getHabit, type HabitRow } from "../repos/habits.js";
import { getNote } from "../repos/notes.js";
import { getProject, getTask, getTasksByIds, type BlockRow, type DayPlanRow, type ProjectRow, type TaskRow } from "../repos/planner.js";

export function toProjectDto(row: ProjectRow, counts?: { open: number; done: number }): ProjectDto {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null,
    openTasks: counts?.open ?? 0,
    doneTasks: counts?.done ?? 0,
  };
}

export function toTaskDto(row: TaskRow): TaskDto {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    notes: row.notes,
    status: row.status,
    dueDate: row.dueDate,
    sortOrder: row.sortOrder,
    habitId: row.habitId,
    noteId: row.noteId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

export function habitRef(habit: HabitRow, unmask: boolean): BlockHabitRef {
  const masked = habit.isPrivate && !unmask;
  return { id: habit.id, name: masked ? (habit.displayLabel ?? "Private habit") : habit.name, kind: habit.kind, masked };
}

export function toBlockDto(row: BlockRow, task: TaskRow | null, habit: HabitRow | null, unmask: boolean): BlockDto {
  return {
    id: row.id,
    localDate: row.localDate,
    startMinute: row.startMinute,
    durationMin: row.durationMin,
    title: row.title,
    taskId: row.taskId,
    habitId: row.habitId,
    note: row.note,
    status: row.status,
    startedAt: row.startedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    task: task ? toTaskDto(task) : null,
    habit: habit ? habitRef(habit, unmask) : null,
  };
}

export function toDayPlanDto(row: DayPlanRow, mainTask: TaskRow | null): DayPlanDto {
  return {
    localDate: row.localDate,
    mainTaskId: row.mainTaskId,
    mainText: row.mainText,
    completedAt: row.completedAt?.toISOString() ?? null,
    closedAt: row.closedAt?.toISOString() ?? null,
    hardHabitId: row.hardHabitId,
    updatedAt: row.updatedAt.toISOString(),
    mainTask: mainTask ? toTaskDto(mainTask) : null,
    title: mainTask?.title ?? row.mainText ?? null,
  };
}

/** Loads blocks' tasks and habits in two queries and builds DTOs. */
export async function toBlockDtos(tx: Tx, ownerId: string, rows: BlockRow[], habitsById: Map<string, HabitRow>, unmask: boolean): Promise<BlockDto[]> {
  const taskIds = [...new Set(rows.map((r) => r.taskId).filter((x): x is string => Boolean(x)))];
  const tasksById = await getTasksByIds(tx, ownerId, taskIds);
  return rows.map((r) => toBlockDto(r, r.taskId ? (tasksById.get(r.taskId) ?? null) : null, r.habitId ? (habitsById.get(r.habitId) ?? null) : null, unmask));
}

// ---- Reference checks: a referenced id must exist for this owner, otherwise 400 (never a 500 from a FK) ----

export async function assertTask(tx: Tx, ownerId: string, id: string | null | undefined): Promise<void> {
  if (!id) return;
  const t = await getTask(tx, ownerId, id);
  if (!t || t.deletedAt) throw new ApiHttpError(400, "validation", "Unknown task");
}
export async function assertProject(tx: Tx, ownerId: string, id: string | null | undefined): Promise<void> {
  if (!id) return;
  if (!(await getProject(tx, ownerId, id))) throw new ApiHttpError(400, "validation", "Unknown project");
}
export async function assertHabit(tx: Tx, ownerId: string, id: string | null | undefined): Promise<void> {
  if (!id) return;
  if (!(await getHabit(tx, ownerId, id))) throw new ApiHttpError(400, "validation", "Unknown habit");
}
export async function assertNote(tx: Tx, ownerId: string, id: string | null | undefined): Promise<void> {
  if (!id) return;
  if (!(await getNote(tx, ownerId, id))) throw new ApiHttpError(400, "validation", "Unknown note");
}
