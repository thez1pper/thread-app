import { addDays, eachDay, nextBlock, planningDateOf, planningMinuteOf, weekStartOf, type ActiveResetDto, type TodayDto, type TodayItemDto } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { findDayNote } from "../repos/notes.js";
import { getDayPlan, getTask, listBlocks, listTasks } from "../repos/planner.js";
import { listActiveResets } from "../repos/resets.js";
import { getReview } from "../repos/reviews.js";
import { ensureSettings } from "../repos/settings.js";
import { loadHabits, toCheckinDto, toHabitDto, toResetDto } from "../services/habits.js";
import { toBlockDtos, toDayPlanDto, toTaskDto } from "../services/planner.js";

/**
 * Today: habit check-ins first, then the single Main Commitment and the next planned block.
 * Private habits stay masked unless the owner chose otherwise.
 */
export function todayRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const nowAt = now();
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<TodayDto> => {
      const settings = await ensureSettings(tx, ownerId);
      const today = planningDateOf(nowAt, settings);
      const nowMinute = planningMinuteOf(nowAt, settings);
      const requested = c.req.query("date");
      if (requested && requested !== today) throw new ApiHttpError(400, "validation", "Only today can be requested in this version");
      const [loaded, activeRows, blocks, dayPlan, journal, openTasks] = await Promise.all([
        loadHabits(tx, ownerId, settings, nowAt),
        listActiveResets(tx, ownerId),
        listBlocks(tx, ownerId, { from: today, to: today }),
        getDayPlan(tx, ownerId, today),
        findDayNote(tx, ownerId, today),
        listTasks(tx, ownerId, { status: "open" }),
      ]);
      // A task that is today's Main Commitment is one identity: pinned at the top, never repeated under "Anytime today" (D65).
      const dueTasks = openTasks
        .filter((t) => t.dueDate !== null && t.dueDate <= today && t.id !== dayPlan?.mainTaskId)
        .sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? ""))
        .map(toTaskDto);
      // Review nudge: first three days of the week, last week unreviewed, and at least one habit old enough to have been reviewed.
      const weekStart = weekStartOf(today, settings.weekStart);
      const previousWeekStart = addDays(weekStart, -7);
      const inWindow = eachDay(weekStart, today).length <= 3;
      const hadHabitsLastWeek = loaded.some((l) => planningDateOf(l.habit.createdAt, settings) < weekStart);
      const previousReview = inWindow && hadHabitsLastWeek ? await getReview(tx, ownerId, previousWeekStart) : null;
      const reviewNudge = inWindow && hadHabitsLastWeek && !previousReview?.completedAt ? { weekStart: previousWeekStart } : null;
      // Reminders: yesterday's unlogged day habits and pauses about to end. Names go through the same masking as the list.
      const yesterday = addDays(today, -1);
      const displayName = (l: (typeof loaded)[number]) => toHabitDto(l.habit, l.versions, l.ev, { unmask: settings.showPrivateNames }).name;
      const yesterdayUnlogged = loaded
        .filter((l) => l.ev.periods.some((p) => p.scope === "day" && p.start === yesterday && p.state === "not_logged"))
        .map((l) => ({ habitId: l.habit.id, name: displayName(l) }));
      const soon = addDays(today, 2);
      const pausesEnding = loaded.flatMap((l) =>
        l.pauses.filter((p) => p.fromDate <= today && p.toDate >= today && p.toDate <= soon).map((p) => ({ habitId: l.habit.id, name: displayName(l), until: p.toDate })),
      );
      const unmask = settings.showPrivateNames;
      const byId = new Map(loaded.map((l) => [l.habit.id, l]));
      const items = loaded
        .filter((l) => l.ev.current !== null)
        .map(
          (l): TodayItemDto => ({
            habit: toHabitDto(l.habit, l.versions, l.ev, { unmask }),
            entries: l.entries.filter((e) => e.localDate >= l.ev.current!.start && e.localDate <= l.ev.current!.end).map((e) => toCheckinDto(e)),
          }),
        );
      const activeResets = activeRows.flatMap((row): ActiveResetDto[] => {
        const l = byId.get(row.habitId);
        if (!l) return [];
        const habit = toHabitDto(l.habit, l.versions, l.ev, { unmask });
        // Outside the detail page a masked habit reveals nothing but its label – not even the chosen action.
        const session = habit.masked ? { ...toResetDto(row), chosenAction: null } : toResetDto(row);
        return [{ session, habit }];
      });
      const habitsRows = new Map(loaded.map((l) => [l.habit.id, l.habit]));
      const blockDtos = await toBlockDtos(tx, ownerId, blocks, habitsRows, unmask);
      const next = nextBlock(blockDtos, today, nowMinute);
      const mainTask = dayPlan?.mainTaskId ? await getTask(tx, ownerId, dayPlan.mainTaskId) : null;
      return {
        date: today,
        nowMinute,
        items,
        activeResets,
        mainCommitment: dayPlan && (dayPlan.mainTaskId || dayPlan.mainText) ? toDayPlanDto(dayPlan, mainTask) : null,
        nextBlock: next,
        blocksLeft: blockDtos.filter((b) => b.status === "planned" || b.status === "started").length,
        journalNoteId: journal?.id ?? null,
        dueTasks,
        reviewNudge,
        blocks: blockDtos,
        yesterdayUnlogged,
        pausesEnding,
        dayClosedAt: dayPlan?.closedAt?.toISOString() ?? null,
        hardHabitId: dayPlan?.hardHabitId ?? null,
      };
    });
    return c.json(dto);
  });
  return r;
}
