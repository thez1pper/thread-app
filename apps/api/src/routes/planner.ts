import {
  BlockCopySchema,
  BlockCreateSchema,
  BlockUpdateSchema,
  DayPlanHardHabitSchema,
  DayPlanMainSchema,
  LocalDateSchema,
  ProjectCreateSchema,
  ProjectUpdateSchema,
  TaskCreateSchema,
  TaskStatusSchema,
  TaskUpdateSchema,
  addDays,
  eachDay,
  planningDateOf,
  weekStartOf,
  type PlanDayDto,
  type PlanWeekDto,
} from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson, uuidParam } from "../lib/http.js";
import { listHabits, type HabitRow } from "../repos/habits.js";
import {
  clearDayPlanMain,
  setDayPlanClosed,
  setDayPlanHardHabit,
  createBlock,
  createProject,
  createTask,
  deleteBlock,
  deleteTask,
  getBlock,
  getDayPlan,
  getTask,
  getTasksByIds,
  listBlocks,
  listDayPlans,
  listProjects,
  listTasks,
  setDayPlanCompleted,
  setDayPlanMain,
  taskCountsByProject,
  updateBlock,
  updateProject,
  updateTask,
} from "../repos/planner.js";
import { ensureSettings } from "../repos/settings.js";
import { assertHabit, assertNote, assertProject, assertTask, toBlockDtos, toDayPlanDto, toProjectDto, toTaskDto } from "../services/planner.js";

function parseDate(value: string | undefined, fallback: string, name = "date"): string {
  if (!value) return fallback;
  const parsed = LocalDateSchema.safeParse(value);
  if (!parsed.success) throw new ApiHttpError(400, "validation", `${name} must be a calendar date (YYYY-MM-DD)`);
  return parsed.data;
}

async function habitsById(tx: Parameters<typeof listHabits>[0], ownerId: string): Promise<Map<string, HabitRow>> {
  const rows = await listHabits(tx, ownerId, { includeArchived: true });
  return new Map(rows.map((h) => [h.id, h]));
}

export function projectsRoutes(db: Database) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const includeArchived = c.req.query("includeArchived") === "1";
    const projects = await withOwnerTx(db, ownerId, async (tx) => {
      const [rows, counts] = await Promise.all([listProjects(tx, ownerId, { includeArchived }), taskCountsByProject(tx, ownerId)]);
      return rows.map((p) => toProjectDto(p, counts.get(p.id)));
    });
    return c.json({ projects });
  });
  r.post("/", async (c) => {
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, ProjectCreateSchema);
    const row = await withOwnerTx(db, ownerId, (tx) => createProject(tx, ownerId, input.name));
    return c.json(toProjectDto(row), 201);
  });
  r.put("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const patch = await parseJson(c, ProjectUpdateSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await updateProject(tx, ownerId, id, patch);
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
      const counts = await taskCountsByProject(tx, ownerId);
      return toProjectDto(row, counts.get(row.id));
    });
    return c.json(dto);
  });
  return r;
}

export function tasksRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const statusQ = c.req.query("status");
    const status = statusQ ? TaskStatusSchema.safeParse(statusQ) : null;
    if (status && !status.success) throw new ApiHttpError(400, "validation", "status must be open, done or dropped");
    const projectQ = c.req.query("projectId");
    const tasks = await withOwnerTx(db, ownerId, (tx) =>
      listTasks(tx, ownerId, {
        status: status?.success ? status.data : undefined,
        projectId: projectQ === undefined ? undefined : projectQ === "none" ? null : projectQ,
      }),
    );
    return c.json({ tasks: tasks.map(toTaskDto) });
  });
  r.post("/", async (c) => {
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, TaskCreateSchema);
    const row = await withOwnerTx(db, ownerId, async (tx) => {
      await Promise.all([assertProject(tx, ownerId, input.projectId), assertHabit(tx, ownerId, input.habitId), assertNote(tx, ownerId, input.noteId)]);
      return createTask(tx, ownerId, input);
    });
    return c.json(toTaskDto(row), 201);
  });
  r.put("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const patch = await parseJson(c, TaskUpdateSchema);
    const row = await withOwnerTx(db, ownerId, async (tx) => {
      await Promise.all([assertProject(tx, ownerId, patch.projectId), assertHabit(tx, ownerId, patch.habitId), assertNote(tx, ownerId, patch.noteId)]);
      const updated = await updateTask(tx, ownerId, id, patch, now());
      if (!updated) throw new ApiHttpError(404, "not_found", "Not found");
      return updated;
    });
    return c.json(toTaskDto(row));
  });
  r.delete("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const row = await withOwnerTx(db, ownerId, (tx) => deleteTask(tx, ownerId, id));
    if (!row) throw new ApiHttpError(404, "not_found", "Not found");
    return c.json(toTaskDto(row));
  });
  return r;
}

export function planRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();

  /** The plan of one day: blocks (with task/habit refs), the Main Commitment, open tasks and projects to pick from. */
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<PlanDayDto> => {
      const settings = await ensureSettings(tx, ownerId);
      const today = planningDateOf(now(), settings);
      const date = parseDate(c.req.query("date"), today);
      if (date > addDays(today, 365) || date < addDays(today, -3650)) throw new ApiHttpError(400, "validation", "date out of range");
      const [blocks, dayPlan, openTasks, doneTasks, projects, counts, habits] = await Promise.all([
        listBlocks(tx, ownerId, { from: date, to: date }),
        getDayPlan(tx, ownerId, date),
        listTasks(tx, ownerId, { status: "open" }),
        listTasks(tx, ownerId, { status: "done" }),
        listProjects(tx, ownerId),
        taskCountsByProject(tx, ownerId),
        habitsById(tx, ownerId),
      ]);
      const mainTask = dayPlan?.mainTaskId ? await getTask(tx, ownerId, dayPlan.mainTaskId) : null;
      return {
        date,
        today,
        blocks: await toBlockDtos(tx, ownerId, blocks, habits, settings.showPrivateNames),
        dayPlan: dayPlan ? toDayPlanDto(dayPlan, mainTask) : null,
        openTasks: openTasks.map(toTaskDto),
        doneTasks: doneTasks.filter((t) => t.completedAt && planningDateOf(t.completedAt, settings) === date).map(toTaskDto),
        projects: projects.map((p) => toProjectDto(p, counts.get(p.id))),
      };
    });
    return c.json(dto);
  });

  /** Seven days around `date` (default: this week): block counts, main commitment, tasks due – for the week strip in Plan. */
  r.get("/week", async (c) => {
    const ownerId = c.get("ownerId");
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<PlanWeekDto> => {
      const settings = await ensureSettings(tx, ownerId);
      const today = planningDateOf(now(), settings);
      const anchor = parseDate(c.req.query("date"), today);
      if (anchor > addDays(today, 365) || anchor < addDays(today, -3650)) throw new ApiHttpError(400, "validation", "date out of range");
      const from = weekStartOf(anchor, settings.weekStart);
      const to = addDays(from, 6);
      const [blocks, dayPlans, openTasks] = await Promise.all([listBlocks(tx, ownerId, { from, to }), listDayPlans(tx, ownerId), listTasks(tx, ownerId, { status: "open" })]);
      const plans = dayPlans.filter((d) => d.localDate >= from && d.localDate <= to);
      const mainTasks = await getTasksByIds(
        tx,
        ownerId,
        plans.flatMap((d) => (d.mainTaskId ? [d.mainTaskId] : [])),
      );
      return {
        from,
        to,
        today,
        days: eachDay(from, to).map((date) => {
          const dayBlocks = blocks.filter((b) => b.localDate === date);
          const dp = plans.find((d) => d.localDate === date) ?? null;
          const title = dp ? (dp.mainTaskId ? (mainTasks.get(dp.mainTaskId)?.title ?? null) : dp.mainText) : null;
          return {
            date,
            blocks: { planned: dayBlocks.length, done: dayBlocks.filter((b) => b.status === "done").length, skipped: dayBlocks.filter((b) => b.status === "skipped").length },
            main: dp && title ? { title, completed: dp.completedAt !== null } : null,
            due: openTasks.filter((t) => t.dueDate === date).length,
          };
        }),
      };
    });
    return c.json(dto);
  });

  r.post("/blocks", async (c) => {
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, BlockCreateSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      await Promise.all([assertTask(tx, ownerId, input.taskId), assertHabit(tx, ownerId, input.habitId)]);
      const settings = await ensureSettings(tx, ownerId);
      const row = await createBlock(tx, ownerId, input);
      const [dtoRow] = await toBlockDtos(tx, ownerId, [row], await habitsById(tx, ownerId), settings.showPrivateNames);
      return dtoRow!;
    });
    return c.json(dto, 201);
  });

  /** Routine days: copy another day's blocks as planned blocks. Skipped blocks and exact duplicates on the target day are left out. */
  r.post("/blocks/copy", async (c) => {
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, BlockCopySchema);
    const created = await withOwnerTx(db, ownerId, async (tx) => {
      const settings = await ensureSettings(tx, ownerId);
      const today = planningDateOf(now(), settings);
      for (const d of [input.from, input.to]) if (d > addDays(today, 365) || d < addDays(today, -3650)) throw new ApiHttpError(400, "validation", "date out of range");
      const [source, existing, habits, openTasks] = await Promise.all([
        listBlocks(tx, ownerId, { from: input.from, to: input.from }),
        listBlocks(tx, ownerId, { from: input.to, to: input.to }),
        habitsById(tx, ownerId),
        listTasks(tx, ownerId, { status: "open" }),
      ]);
      const openTaskIds = new Set(openTasks.map((t) => t.id));
      const rows = [];
      for (const b of source) {
        if (b.status === "skipped") continue;
        if (existing.some((e) => e.startMinute === b.startMinute && e.title === b.title)) continue;
        const habit = b.habitId ? habits.get(b.habitId) : undefined;
        rows.push(
          await createBlock(tx, ownerId, {
            localDate: input.to,
            startMinute: b.startMinute,
            durationMin: b.durationMin,
            title: b.title,
            habitId: habit && !habit.archivedAt ? b.habitId : null,
            taskId: b.taskId && openTaskIds.has(b.taskId) ? b.taskId : null,
            note: b.note,
          }),
        );
      }
      return toBlockDtos(tx, ownerId, rows, habits, settings.showPrivateNames);
    });
    return c.json({ created }, 201);
  });

  r.put("/blocks/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const patch = await parseJson(c, BlockUpdateSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      await Promise.all([assertTask(tx, ownerId, patch.taskId), assertHabit(tx, ownerId, patch.habitId)]);
      const row = await updateBlock(tx, ownerId, id, patch, now());
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const [dtoRow] = await toBlockDtos(tx, ownerId, [row], await habitsById(tx, ownerId), settings.showPrivateNames);
      return dtoRow!;
    });
    return c.json(dto);
  });

  r.delete("/blocks/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await deleteBlock(tx, ownerId, id);
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const [dtoRow] = await toBlockDtos(tx, ownerId, [row], await habitsById(tx, ownerId), settings.showPrivateNames);
      return dtoRow!;
    });
    return c.json(dto);
  });

  r.get("/blocks/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await getBlock(tx, ownerId, id);
      if (!row || row.deletedAt) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const [dtoRow] = await toBlockDtos(tx, ownerId, [row], await habitsById(tx, ownerId), settings.showPrivateNames);
      return dtoRow!;
    });
    return c.json(dto);
  });

  /** Main Commitment of a day – one task or one line; a second PUT replaces it. */
  r.put("/:date/main", async (c) => {
    const ownerId = c.get("ownerId");
    const date = parseDate(c.req.param("date"), "", "date");
    const input = await parseJson(c, DayPlanMainSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      await assertTask(tx, ownerId, input.taskId);
      const row = await setDayPlanMain(tx, ownerId, date, input);
      const mainTask = row.mainTaskId ? await getTask(tx, ownerId, row.mainTaskId) : null;
      return toDayPlanDto(row, mainTask);
    });
    return c.json(dto);
  });

  r.delete("/:date/main", async (c) => {
    const ownerId = c.get("ownerId");
    const date = parseDate(c.req.param("date"), "", "date");
    const row = await withOwnerTx(db, ownerId, (tx) => clearDayPlanMain(tx, ownerId, date));
    if (!row) throw new ApiHttpError(404, "not_found", "Not found");
    return c.json(toDayPlanDto(row, null));
  });

  r.post("/:date/main/complete", async (c) => {
    const ownerId = c.get("ownerId");
    const date = parseDate(c.req.param("date"), "", "date");
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await setDayPlanCompleted(tx, ownerId, date, true, now());
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
      const mainTask = row.mainTaskId ? await getTask(tx, ownerId, row.mainTaskId) : null;
      if (mainTask && mainTask.status === "open") await updateTask(tx, ownerId, mainTask.id, { status: "done" }, now());
      return toDayPlanDto(row, mainTask ? ((await getTask(tx, ownerId, mainTask.id)) ?? mainTask) : null);
    });
    return c.json(dto);
  });

  r.post("/:date/main/reopen", async (c) => {
    const ownerId = c.get("ownerId");
    const date = parseDate(c.req.param("date"), "", "date");
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await setDayPlanCompleted(tx, ownerId, date, false, now());
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
      const mainTask = row.mainTaskId ? await getTask(tx, ownerId, row.mainTaskId) : null;
      // One identity (D65): reopening the commitment reopens the task it points at.
      if (mainTask && mainTask.status === "done") await updateTask(tx, ownerId, mainTask.id, { status: "open" }, now());
      return toDayPlanDto(row, mainTask ? ((await getTask(tx, ownerId, mainTask.id)) ?? mainTask) : null);
    });
    return c.json(dto);
  });

  /** "Close the day": an explicit end state. Open check-ins stay unlogged, open tasks stay open – closing records nothing. */
  r.post("/:date/close", async (c) => {
    const ownerId = c.get("ownerId");
    const date = parseDate(c.req.param("date"), "", "date");
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const existing = await getDayPlan(tx, ownerId, date);
      const row = existing?.closedAt ? existing : await setDayPlanClosed(tx, ownerId, date, true, now());
      const mainTask = row.mainTaskId ? await getTask(tx, ownerId, row.mainTaskId) : null;
      return toDayPlanDto(row, mainTask);
    });
    return c.json(dto);
  });

  r.post("/:date/reopen", async (c) => {
    const ownerId = c.get("ownerId");
    const date = parseDate(c.req.param("date"), "", "date");
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await setDayPlanClosed(tx, ownerId, date, false, now());
      const mainTask = row.mainTaskId ? await getTask(tx, ownerId, row.mainTaskId) : null;
      return toDayPlanDto(row, mainTask);
    });
    return c.json(dto);
  });

  /** Morning pass: "Which rule will be hard today?" – a flag on the day, never a check-in. */
  r.put("/:date/hard-habit", async (c) => {
    const ownerId = c.get("ownerId");
    const date = parseDate(c.req.param("date"), "", "date");
    const input = await parseJson(c, DayPlanHardHabitSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      await assertHabit(tx, ownerId, input.habitId);
      const row = await setDayPlanHardHabit(tx, ownerId, date, input.habitId);
      const mainTask = row.mainTaskId ? await getTask(tx, ownerId, row.mainTaskId) : null;
      return toDayPlanDto(row, mainTask);
    });
    return c.json(dto);
  });

  return r;
}
