import {
  LocalDateSchema,
  ReviewSaveSchema,
  addCounts,
  addDays,
  countPeriods,
  countsSentence,
  emptyCounts,
  hourHistogram,
  localDateOf,
  peakWindow,
  periodsIn,
  weekRangeOf,
  weekdayBreakdown,
  weeklySeries,
  type HabitStatsDto,
  type HabitWeekSummaryDto,
  type ReviewDto,
  type ReviewRecordDto,
} from "@thread/core";
import type { Counts } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson, uuidParam } from "../lib/http.js";
import { getHabit } from "../repos/habits.js";
import { listBlocks, listDayPlans, listTasks } from "../repos/planner.js";
import { getReview, saveReview, type ReviewRow } from "../repos/reviews.js";
import { pausedDaysIn } from "../services/habits.js";
import { ensureSettings } from "../repos/settings.js";
import { listUrges } from "../repos/urges.js";
import { loadHabit, loadHabits, toHabitDto } from "../services/habits.js";

function toReviewRecord(row: ReviewRow): ReviewRecordDto {
  return {
    weekStart: row.weekStart,
    obstacle: row.obstacle,
    change: row.change,
    changeKind: row.changeKind,
    changeRefId: row.changeRefId,
    completedAt: row.completedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function reviewRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();

  /** The weekly review: counts with named denominators per habit and overall, planner summary, saved reflection. */
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const includePrivate = c.req.query("includePrivate") === "1";
    const nowAt = now();
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<ReviewDto> => {
      const settings = await ensureSettings(tx, ownerId);
      const today = localDateOf(nowAt, settings.timezone);
      const weekQ = c.req.query("week");
      const anchor = weekQ ? LocalDateSchema.safeParse(weekQ) : null;
      if (anchor && !anchor.success) throw new ApiHttpError(400, "validation", "week must be a calendar date (YYYY-MM-DD)");
      const range = weekRangeOf(anchor?.success ? anchor.data : today, settings.weekStart);
      if (range.from > today) throw new ApiHttpError(400, "validation", "That week has not started yet");

      const [loaded, tasksAll, blocks, dayPlans, review, previous] = await Promise.all([
        loadHabits(tx, ownerId, settings, nowAt, { includeArchived: true }),
        listTasks(tx, ownerId, { includeDeleted: true }),
        listBlocks(tx, ownerId, range),
        listDayPlans(tx, ownerId),
        getReview(tx, ownerId, range.from),
        getReview(tx, ownerId, addDays(range.from, -7)),
      ]);
      const unmask = settings.showPrivateNames;
      const showPrivate = unmask || includePrivate;

      let totals = emptyCounts();
      let privateHidden = 0;
      const habits: HabitWeekSummaryDto[] = [];
      for (const l of loaded) {
        const periods = periodsIn(l.ev, range);
        // Paused days up to today count as "paused", never as scheduled; a habit paused all week still shows up, labelled.
        const pausedDays = pausedDaysIn(l.pauses, { from: range.from, to: range.to < today ? range.to : today });
        if (periods.length === 0 && pausedDays === 0) continue;
        if (l.habit.isPrivate && !showPrivate) {
          privateHidden++;
          continue;
        }
        const counts = countPeriods(periods);
        totals = addCounts(totals, counts);
        const unit = periods[0]?.scope ?? "day";
        const sentence = periods.length === 0 ? `Paused ${pausedDays} day${pausedDays === 1 ? "" : "s"} – nothing scheduled so far this week` : countsSentence(counts, unit);
        habits.push({ habit: toHabitDto(l.habit, l.versions, l.ev, { unmask }), counts, sentence, periods, unit, pausedDays });
      }

      // Last week's numbers next to this week's – same habits, same private-habit rule, no judgement attached.
      const previousRange = { from: addDays(range.from, -7), to: addDays(range.from, -1) };
      let previousTotals: Counts | null = null;
      for (const l of loaded) {
        if (l.habit.isPrivate && !showPrivate) continue;
        const periods = periodsIn(l.ev, previousRange);
        if (periods.length === 0) continue;
        previousTotals = addCounts(previousTotals ?? emptyCounts(), countPeriods(periods));
      }

      const inWeek = (iso: Date | null | undefined) => {
        if (!iso) return false;
        const d = localDateOf(iso, settings.timezone);
        return d >= range.from && d <= range.to;
      };
      const urgeLists = await Promise.all(loaded.filter((l) => l.habit.kind === "quit" && (showPrivate || !l.habit.isPrivate)).map((l) => listUrges(tx, ownerId, l.habit.id, { from: range.from })));
      const urges = urgeLists.flat().filter((u) => u.localDate <= range.to).length;

      return {
        weekStart: range.from,
        weekEnd: range.to,
        today,
        closed: range.to < today,
        totals,
        totalsSentence: countsSentence(totals, "period"),
        habits,
        privateHidden,
        tasks: {
          done: tasksAll.filter((t) => t.status === "done" && inWeek(t.completedAt)).length,
          dropped: tasksAll.filter((t) => t.status === "dropped" && inWeek(t.updatedAt)).length,
          createdOpen: tasksAll.filter((t) => t.status === "open" && !t.deletedAt && inWeek(t.createdAt)).length,
        },
        blocks: {
          planned: blocks.length,
          done: blocks.filter((b) => b.status === "done").length,
          skipped: blocks.filter((b) => b.status === "skipped").length,
        },
        mainCommitments: {
          set: dayPlans.filter((d) => d.localDate >= range.from && d.localDate <= range.to && (d.mainTaskId || d.mainText)).length,
          completed: dayPlans.filter((d) => d.localDate >= range.from && d.localDate <= range.to && d.completedAt).length,
        },
        urges,
        review: review ? toReviewRecord(review) : null,
        previous: previous ? toReviewRecord(previous) : null,
        previousTotals,
      };
    });
    return c.json(dto);
  });

  /** Save obstacle / change for a week (upsert). */
  r.put("/:weekStart", async (c) => {
    const ownerId = c.get("ownerId");
    const parsed = LocalDateSchema.safeParse(c.req.param("weekStart"));
    if (!parsed.success) throw new ApiHttpError(400, "validation", "weekStart must be a calendar date (YYYY-MM-DD)");
    const input = await parseJson(c, ReviewSaveSchema);
    const row = await withOwnerTx(db, ownerId, async (tx) => {
      const settings = await ensureSettings(tx, ownerId);
      const normalized = weekRangeOf(parsed.data, settings.weekStart).from;
      return saveReview(tx, ownerId, normalized, input, now());
    });
    return c.json(toReviewRecord(row));
  });

  return r;
}

/** Charts data for one habit: 12-week series, weekday pattern, risk hours. */
export function habitStatsRoute(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();
  r.get("/:id/stats", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const weeksQ = Number(c.req.query("weeks") ?? 12);
    const weeks = Number.isInteger(weeksQ) && weeksQ >= 1 && weeksQ <= 52 ? weeksQ : 12;
    const nowAt = now();
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<HabitStatsDto> => {
      const habit = await getHabit(tx, ownerId, id);
      if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const loaded = await loadHabit(tx, ownerId, habit, settings, nowAt);
      const series = weeklySeries(loaded.ev, weeks, settings.weekStart);
      const weekdays = weekdayBreakdown(loaded.ev);
      const riskInstants: Date[] = loaded.entries.filter((e) => !e.deletedAt && (e.entryType === "quit_broke" || e.entryType === "build_skip")).map((e) => e.recordedAt);
      if (habit.kind === "quit") {
        const urges = await listUrges(tx, ownerId, habit.id);
        for (const u of urges) riskInstants.push(u.loggedAt);
      }
      const riskHours = hourHistogram(riskInstants, settings.timezone);
      const closedDays = weekdays.filter((w) => w.scheduled > 0);
      const rate = (w: (typeof weekdays)[number]) => w.met / w.scheduled;
      const best = closedDays.length > 1 ? closedDays.reduce((a, b) => (rate(b) > rate(a) ? b : a)) : null;
      const worst = closedDays.length > 1 ? closedDays.reduce((a, b) => (rate(b) < rate(a) ? b : a)) : null;
      return {
        habitId: habit.id,
        weeks: series,
        weekdays,
        riskHours,
        riskWindow: peakWindow(riskHours),
        bestWeekday: best && worst && best.weekday !== worst.weekday ? best.weekday : null,
        worstWeekday: best && worst && best.weekday !== worst.weekday ? worst.weekday : null,
      };
    });
    return c.json(dto);
  });
  return r;
}
