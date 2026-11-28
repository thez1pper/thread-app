// Streak engine. Pure functions over rule versions and check-in entries; no I/O, no stored counters.
// Definitions: states, streaks and periods as recorded in docs/02-entscheidungen.md and pinned by test/engine.test.ts.
import {
  addDays,
  compareLocalDate,
  eachDay,
  maxLocalDate,
  weekEndOf,
  weekStartOf,
  weekdayOf,
  type LocalDate,
} from "./calendar.js";
import { entryTypeMatchesKind, type EngineEntry, type PlanningSettings, type RuleVersion } from "./entries.js";
import { planningDateOf } from "./planning-day.js";
import { minimumOf, periodScopeOf, targetOf, type HabitKind, type HabitRule } from "./rules.js";

export type PeriodState = "pending" | "met" | "met_full" | "missed" | "not_logged";

export type Progress =
  | {
      kind: "build";
      measure: "boolean" | "duration" | "quantity";
      unit: string | null;
      /** Sum of logged values in the period (1 per done entry for boolean habits). */
      value: number;
      minimum: number;
      target: number;
      skipped: boolean;
      /** Weekly schedules only. */
      targetDays?: number;
      metDays?: number;
      fullDays?: number;
    }
  | {
      kind: "reduce";
      measure: "duration" | "count";
      eventsTotal: number;
      confirmedTotal: number | null;
      max: number;
      over: boolean;
    }
  | { kind: "quit"; kept: boolean; broke: boolean };

export interface PeriodResult {
  key: string;
  scope: "day" | "week";
  start: LocalDate;
  /** Inclusive. */
  end: LocalDate;
  closed: boolean;
  state: PeriodState;
  ruleVersion: number;
  progress: Progress;
  entryIds: string[];
  hasLateEntries: boolean;
}

export interface Streaks {
  /** Consecutive verified periods that met the participation threshold. */
  participation: number;
  /** Consecutive verified periods that reached the full target (build) – equals participation for reduce/quit. */
  full: number;
  bestParticipation: number;
  bestFull: number;
}

export interface Counts {
  scheduled: number;
  met: number;
  metFull: number;
  missed: number;
  notLogged: number;
  pending: number;
}

export interface Evaluation {
  today: LocalDate;
  /** All periods from the first rule version up to today, chronological. */
  periods: PeriodResult[];
  /** The period that contains today, if the habit is scheduled today. */
  current: PeriodResult | null;
  streaks: Streaks;
  /** Counts over the requested range (defaults to all periods). */
  counts: Counts;
  /** Counts over all periods. */
  allCounts: Counts;
  /** End date of the pause that contains today, if any. */
  pausedUntil: LocalDate | null;
  /** Paused days inside the requested range (or overall), for honest review sentences. */
  pausedDays: number;
}

export interface EvaluateInput {
  kind: HabitKind;
  ruleVersions: RuleVersion[];
  entries: EngineEntry[];
  settings: PlanningSettings;
  now: Date;
  range?: { from: LocalDate; to: LocalDate };
  /** Last planning date to evaluate (e.g. the day a habit was archived). Defaults to today. */
  until?: LocalDate;
  /** Pauses (illness, travel): paused days are not scheduled – neither met nor "not logged". */
  pauses?: Array<{ from: LocalDate; to: LocalDate }>;
}

interface Segment {
  version: RuleVersion;
  start: LocalDate;
  end: LocalDate;
  /** True when the segment ends because a newer rule version starts (not because today was reached). */
  endsByVersionChange: boolean;
}

export function sortRuleVersions(versions: RuleVersion[]): RuleVersion[] {
  return [...versions].sort((a, b) => a.version - b.version || compareLocalDate(a.effectiveFrom, b.effectiveFrom));
}

/** Rule version in force on a given date (the latest version whose effectiveFrom is on or before the date). */
export function ruleVersionOn(versions: RuleVersion[], date: LocalDate): RuleVersion | null {
  let found: RuleVersion | null = null;
  for (const v of sortRuleVersions(versions)) if (v.effectiveFrom <= date) found = v;
  return found;
}

function segments(versions: RuleVersion[], last: LocalDate): Segment[] {
  const sorted = sortRuleVersions(versions);
  const out: Segment[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const v = sorted[i]!;
    const next = sorted[i + 1];
    if (v.effectiveFrom > last) break;
    const start = v.effectiveFrom;
    const naturalEnd = next ? addDays(next.effectiveFrom, -1) : last;
    const end = naturalEnd < last ? naturalEnd : last;
    if (start > end) continue;
    out.push({ version: v, start, end, endsByVersionChange: Boolean(next) && naturalEnd <= last });
  }
  return out;
}

function isScheduled(rule: HabitRule, date: LocalDate): boolean {
  if (rule.kind === "build" && rule.schedule.type === "weekdays") return rule.schedule.days.includes(weekdayOf(date));
  return true;
}

interface RawPeriod {
  scope: "day" | "week";
  start: LocalDate;
  end: LocalDate;
  version: RuleVersion;
}

function generatePeriods(segs: Segment[], weekStart: number): RawPeriod[] {
  const out: RawPeriod[] = [];
  for (const seg of segs) {
    const rule = seg.version.rule;
    if (periodScopeOf(rule) === "day") {
      for (const date of eachDay(seg.start, seg.end)) {
        if (isScheduled(rule, date)) out.push({ scope: "day", start: date, end: date, version: seg.version });
      }
    } else {
      let cursor = seg.start;
      while (cursor <= seg.end) {
        const ws = weekStartOf(cursor, weekStart);
        const we = weekEndOf(cursor, weekStart);
        const start = maxLocalDate(ws, seg.start);
        // A newer rule version starting mid-week cuts the week short; reaching today does not.
        const end = seg.endsByVersionChange && we > seg.end ? seg.end : we;
        out.push({ scope: "week", start, end, version: seg.version });
        cursor = addDays(we, 1);
      }
    }
  }
  return out;
}

function indexEntries(kind: HabitKind, entries: EngineEntry[], today: LocalDate): Map<LocalDate, EngineEntry[]> {
  const byDate = new Map<LocalDate, EngineEntry[]>();
  for (const e of entries) {
    if (e.deletedAt) continue;
    if (!entryTypeMatchesKind(kind, e.entryType)) continue;
    if (e.localDate > today) continue;
    const list = byDate.get(e.localDate);
    if (list) list.push(e);
    else byDate.set(e.localDate, [e]);
  }
  return byDate;
}

function sum(values: Array<number | null>): number {
  return values.reduce<number>((acc, v) => acc + (v ?? 0), 0);
}

function evaluateBuild(rule: Extract<HabitRule, { kind: "build" }>, p: RawPeriod, byDate: Map<LocalDate, EngineEntry[]>, closed: boolean) {
  const measure = rule.measure;
  const minimum = minimumOf(measure);
  const target = targetOf(measure);
  const unit = measure.type === "duration" ? "min" : measure.type === "quantity" ? measure.unit : null;
  const dates = eachDay(p.start, p.end);
  let total = 0;
  let skipped = false;
  let metDays = 0;
  let fullDays = 0;
  let anyEntry = false;
  const entryIds: string[] = [];
  let hasLate = false;

  for (const date of dates) {
    const list = byDate.get(date) ?? [];
    if (list.length === 0) continue;
    anyEntry = true;
    const done = list.filter((e) => e.entryType === "build_done");
    const dayValue = measure.type === "boolean" ? done.length : sum(done.map((e) => e.value));
    total += dayValue;
    if (list.some((e) => e.entryType === "build_skip")) skipped = true;
    if (dayValue >= minimum) metDays++;
    if (dayValue >= target) fullDays++;
    for (const e of list) {
      entryIds.push(e.id);
      if (e.isLate) hasLate = true;
    }
  }

  let state: PeriodState;
  if (p.scope === "week" && rule.schedule.type === "weekly") {
    const need = rule.schedule.targetDays;
    if (metDays >= need) state = fullDays >= need ? "met_full" : "met";
    else if (closed) state = anyEntry ? "missed" : "not_logged";
    else state = "pending";
  } else if (total >= minimum) {
    state = total >= target ? "met_full" : "met";
  } else if (skipped) {
    state = "missed";
  } else if (closed) {
    state = anyEntry ? "missed" : "not_logged";
  } else {
    state = "pending";
  }

  const progress: Progress = {
    kind: "build",
    measure: measure.type,
    unit,
    value: total,
    minimum,
    target,
    skipped,
    ...(rule.schedule.type === "weekly" ? { targetDays: rule.schedule.targetDays, metDays, fullDays } : {}),
  };
  return { state, progress, entryIds, hasLate };
}

function evaluateReduce(rule: Extract<HabitRule, { kind: "reduce" }>, p: RawPeriod, byDate: Map<LocalDate, EngineEntry[]>, closed: boolean) {
  const entries = eachDay(p.start, p.end).flatMap((d) => byDate.get(d) ?? []);
  const eventsTotal = sum(entries.filter((e) => e.entryType === "reduce_event").map((e) => e.value));
  const closes = entries.filter((e) => e.entryType === "reduce_close");
  // The confirmed total can never be less than what was already logged as events.
  const confirmedTotal = closes.length > 0 ? Math.max(eventsTotal, ...closes.map((e) => e.value ?? 0)) : null;
  const max = rule.limit.max;
  const over = eventsTotal > max || (confirmedTotal !== null && confirmedTotal > max);

  let state: PeriodState;
  if (over) state = "missed";
  else if (confirmedTotal !== null) state = "met";
  else if (closed) state = "not_logged";
  else state = "pending";

  const progress: Progress = { kind: "reduce", measure: rule.limit.measure, eventsTotal, confirmedTotal, max, over };
  return { state, progress, entryIds: entries.map((e) => e.id), hasLate: entries.some((e) => e.isLate) };
}

function evaluateQuit(p: RawPeriod, byDate: Map<LocalDate, EngineEntry[]>, closed: boolean) {
  const entries = byDate.get(p.start) ?? [];
  const broke = entries.some((e) => e.entryType === "quit_broke");
  const kept = entries.some((e) => e.entryType === "quit_kept");
  const state: PeriodState = broke ? "missed" : kept ? "met" : closed ? "not_logged" : "pending";
  const progress: Progress = { kind: "quit", kept, broke };
  return { state, progress, entryIds: entries.map((e) => e.id), hasLate: entries.some((e) => e.isLate) };
}

/**
 * Evaluates one period from its entries – the same rules the full evaluation applies, exposed so the web can
 * mirror a check-in optimistically before the server confirms it (Phase C2). `closed` says whether the period
 * has ended; an open period stays pending unless an entry already decides it.
 */
export function evaluatePeriodWith(rule: HabitRule, period: { scope: "day" | "week"; start: LocalDate; end: LocalDate }, entries: EngineEntry[], closed = false): { state: PeriodState; progress: Progress; entryIds: string[]; hasLateEntries: boolean } {
  const byDate = indexEntries(rule.kind, entries, period.end);
  const raw: RawPeriod = { scope: period.scope, start: period.start, end: period.end, version: { version: 0, effectiveFrom: period.start, rule } };
  const r = rule.kind === "build" ? evaluateBuild(rule, raw, byDate, closed) : rule.kind === "reduce" ? evaluateReduce(rule, raw, byDate, closed) : evaluateQuit(raw, byDate, closed);
  return { state: r.state, progress: r.progress, entryIds: r.entryIds, hasLateEntries: r.hasLate };
}

function isMet(s: PeriodState): boolean {
  return s === "met" || s === "met_full";
}

function streakOf(periods: PeriodResult[], predicate: (p: PeriodResult) => boolean): { current: number; best: number } {
  let i = periods.length - 1;
  while (i >= 0 && periods[i]!.state === "pending") i--;
  let current = 0;
  for (; i >= 0; i--) {
    if (predicate(periods[i]!)) current++;
    else break;
  }
  let best = 0;
  let run = 0;
  for (const p of periods) {
    if (p.state === "pending") continue;
    if (predicate(p)) {
      run++;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return { current, best };
}

function countStates(periods: PeriodResult[]): Counts {
  const c: Counts = { scheduled: periods.length, met: 0, metFull: 0, missed: 0, notLogged: 0, pending: 0 };
  for (const p of periods) {
    if (p.state === "met") c.met++;
    else if (p.state === "met_full") {
      c.met++;
      c.metFull++;
    } else if (p.state === "missed") c.missed++;
    else if (p.state === "not_logged") c.notLogged++;
    else c.pending++;
  }
  return c;
}

export function evaluateHabit(input: EvaluateInput): Evaluation {
  const today = planningDateOf(input.now, input.settings);
  // An archived habit stops generating periods at its archive date – it must never accrue "not logged" days.
  const archived = input.until !== undefined;
  const last = input.until !== undefined && input.until < today ? input.until : today;
  const segs = segments(input.ruleVersions, last);
  const pauses = input.pauses ?? [];
  const isPaused = (date: LocalDate) => pauses.some((p) => p.from <= date && date <= p.to);
  // A paused day is not scheduled. A week counts as paused only when every day of it is paused;
  // a partially paused week keeps its full target – the remaining days can still meet it.
  const raw = generatePeriods(segs, input.settings.weekStart).filter((p) => (p.scope === "day" ? !isPaused(p.start) : !eachDay(p.start, p.end).every(isPaused)));
  const byDate = indexEntries(input.kind, input.entries, today);
  const pausedUntil = pauses.find((p) => p.from <= today && today <= p.to)?.to ?? null;
  const firstStart = segs[0]?.start ?? today;
  const span = input.range ?? { from: firstStart, to: last };
  const pausedDays = pauses.length === 0 ? 0 : eachDay(maxLocalDate(span.from, firstStart), span.to < last ? span.to : last).filter(isPaused).length;

  const evaluated: PeriodResult[] = raw.map((p) => {
    const closed = p.end < today;
    const rule = p.version.rule;
    const r =
      rule.kind === "build"
        ? evaluateBuild(rule, p, byDate, closed)
        : rule.kind === "reduce"
          ? evaluateReduce(rule, p, byDate, closed)
          : evaluateQuit(p, byDate, closed);
    return {
      key: `${p.scope}:${p.start}`,
      scope: p.scope,
      start: p.start,
      end: p.end,
      closed,
      state: r.state,
      ruleVersion: p.version.version,
      progress: r.progress,
      entryIds: r.entryIds,
      hasLateEntries: r.hasLate,
    };
  });
  // The archive day itself only stays in the record if something was logged in its period:
  // archiving must not add a "not logged" period, and it must not erase a check-in made that day.
  const tail = evaluated[evaluated.length - 1];
  const periods = archived && tail && tail.entryIds.length === 0 && (tail.state === "pending" || tail.state === "not_logged") ? evaluated.slice(0, -1) : evaluated;

  const participation = streakOf(periods, (p) => isMet(p.state));
  const full = input.kind === "build" ? streakOf(periods, (p) => p.state === "met_full") : participation;
  // No current period once archived or while paused: nothing is asked for today.
  const current = archived || pausedUntil !== null ? null : (periods.find((p) => p.start <= today && today <= p.end) ?? null);
  const inRange = input.range ? periods.filter((p) => p.end >= input.range!.from && p.start <= input.range!.to) : periods;

  return {
    today,
    periods,
    current,
    streaks: { participation: participation.current, full: full.current, bestParticipation: participation.best, bestFull: full.best },
    counts: countStates(inRange),
    allCounts: countStates(periods),
    pausedUntil,
    pausedDays,
  };
}

/** The last date on which an entry for `localDate` can be recorded without being a late entry. */
export function periodCloseDate(rule: HabitRule, localDate: LocalDate, weekStart: number): LocalDate {
  return periodScopeOf(rule) === "week" ? weekEndOf(localDate, weekStart) : localDate;
}

/** An entry is late when it is recorded after its period has closed (judged in the planning time zone). */
export function isLateEntry(rule: HabitRule, localDate: LocalDate, recordedAt: Date, settings: PlanningSettings): boolean {
  const recordedDate = planningDateOf(recordedAt, settings);
  return recordedDate > periodCloseDate(rule, localDate, settings.weekStart);
}
