import {
  LocalDateSchema,
  ReviewSaveSchema,
  addCounts,
  addDays,
  countPeriods,
  countsSentence,
  emptyCounts,
  planningDateOf,
  periodsIn,
  weekRangeOf,
  type HabitPatternDto,
  type HabitWeekSummaryDto,
  type ReviewDto,
  type ReviewRecordDto,
} from "@thread/core";
import type { Counts } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson } from "../lib/http.js";
import { listBlocks, listDayPlans, listTasks } from "../repos/planner.js";
import { getReview, saveReview, type ReviewRow } from "../repos/reviews.js";
import { ensureSettings } from "../repos/settings.js";
import { listUrges } from "../repos/urges.js";
import { habitPatterns, loadHabits, pausedDaysIn, toHabitDto } from "../services/habits.js";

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
      const today = planningDateOf(nowAt, settings);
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

      // Urges per quit habit (whole record): the week's count and the urge-window pattern both come from this list.
      const shown = loaded.filter((l) => showPrivate || !l.habit.isPrivate);
      const urgesByHabit = new Map(await Promise.all(shown.filter((l) => l.habit.kind === "quit").map(async (l) => [l.habit.id, await listUrges(tx, ownerId, l.habit.id)] as const)));

      let totals = emptyCounts();
      let privateHidden = 0;
      const habits: HabitWeekSummaryDto[] = [];
      const patterns: HabitPatternDto[] = [];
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
        const dto = toHabitDto(l.habit, l.versions, l.ev, { unmask });
        habits.push({ habit: dto, counts, sentence, periods, unit, pausedDays });
        // Pattern sentences carry the same name the review shows: the label for a private habit unless names are revealed.
        patterns.push(...habitPatterns(l, urgesByHabit.get(l.habit.id) ?? [], settings.timezone, dto.name));
      }
      patterns.sort((a, b) => b.pattern.numerator / b.pattern.denominator - a.pattern.numerator / a.pattern.denominator);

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
        const d = planningDateOf(iso, settings);
        return d >= range.from && d <= range.to;
      };
      const urges = [...urgesByHabit.values()].flat().filter((u) => u.localDate >= range.from && u.localDate <= range.to).length;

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
        patterns: patterns.slice(0, 3),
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

