// Patterns as sentences with a denominator (implementation plan, Phase E). No charts, no scores: each sentence
// names what happened and how often it could have happened, and offers exactly one small next move.
import { weekdayOf } from "./calendar.js";
import type { PeriodResult } from "./engine.js";
import { WEEKDAY_NAMES } from "./text.js";

/** Thresholds below which Thread says nothing – a pattern needs evidence, not two bad days. */
export const PATTERN_THRESHOLDS = {
  /** Closed scheduled day periods on one weekday before that weekday can be named. */
  weekdayMinScheduled: 6,
  /** Share of misses (or unlogged days) on that weekday. */
  weekdayMinShare: 0.5,
  /** Logged urges before a time window can be named. */
  urgesMin: 10,
  /** Share of urges inside the two-hour peak window. */
  urgeWindowMinShare: 0.4,
} as const;

export type PatternSuggestion =
  | { kind: "block"; weekday: number; startMinute: number; label: string }
  | { kind: "reminder"; minute: number; label: string }
  | { kind: "rule"; label: string };

export interface Pattern {
  id: "missed-weekday" | "unlogged-weekday" | "urge-window";
  sentence: string;
  numerator: number;
  denominator: number;
  suggestion: PatternSuggestion;
}

function pad(h: number): string {
  return `${String(h % 24).padStart(2, "0")}:00`;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Closed day periods grouped by weekday: [scheduled, missed, notLogged] per weekday 0–6. */
function byWeekday(periods: PeriodResult[]): Array<{ scheduled: number; missed: number; notLogged: number }> {
  const out = Array.from({ length: 7 }, () => ({ scheduled: 0, missed: 0, notLogged: 0 }));
  for (const p of periods) {
    if (p.scope !== "day" || !p.closed) continue;
    const d = out[weekdayOf(p.start)]!;
    d.scheduled++;
    if (p.state === "missed") d.missed++;
    if (p.state === "not_logged") d.notLogged++;
  }
  return out;
}

/** "Missed 4 of 6 Fridays." – the weekday with the highest miss share, if it clears the thresholds. */
export function missedWeekdayPattern(periods: PeriodResult[], defaultStartMinute = 7 * 60 + 30): Pattern | null {
  const days = byWeekday(periods);
  let best: { weekday: number; missed: number; scheduled: number } | null = null;
  days.forEach((d, weekday) => {
    if (d.scheduled < PATTERN_THRESHOLDS.weekdayMinScheduled) return;
    const share = d.missed / d.scheduled;
    if (share < PATTERN_THRESHOLDS.weekdayMinShare) return;
    if (!best || share > best.missed / best.scheduled) best = { weekday, missed: d.missed, scheduled: d.scheduled };
  });
  if (!best) return null;
  const b: { weekday: number; missed: number; scheduled: number } = best;
  const name = WEEKDAY_NAMES[b.weekday]!;
  return {
    id: "missed-weekday",
    sentence: `Missed ${b.missed} of ${b.scheduled} ${name}s.`,
    numerator: b.missed,
    denominator: b.scheduled,
    suggestion: { kind: "block", weekday: b.weekday, startMinute: defaultStartMinute, label: `Plan a block next ${name}` },
  };
}

/** "Not logged on 5 of 8 Mondays." – the weekday most often left unlogged. */
export function unloggedWeekdayPattern(periods: PeriodResult[], reminderMinute = 20 * 60 + 30): Pattern | null {
  const days = byWeekday(periods);
  let best: { weekday: number; notLogged: number; scheduled: number } | null = null;
  days.forEach((d, weekday) => {
    if (d.scheduled < PATTERN_THRESHOLDS.weekdayMinScheduled) return;
    const share = d.notLogged / d.scheduled;
    if (share < PATTERN_THRESHOLDS.weekdayMinShare) return;
    if (!best || share > best.notLogged / best.scheduled) best = { weekday, notLogged: d.notLogged, scheduled: d.scheduled };
  });
  if (!best) return null;
  const b: { weekday: number; notLogged: number; scheduled: number } = best;
  const name = WEEKDAY_NAMES[b.weekday]!;
  return {
    id: "unlogged-weekday",
    sentence: `Not logged on ${b.notLogged} of ${b.scheduled} ${name}s.`,
    numerator: b.notLogged,
    denominator: b.scheduled,
    suggestion: { kind: "reminder", minute: reminderMinute, label: `Daily reminder at ${pad(Math.floor(reminderMinute / 60))}`.replace(":00", `:${String(reminderMinute % 60).padStart(2, "0")}`) },
  };
}

/** The two consecutive hours (wrapping at midnight) holding the most urges. */
export function twoHourPeak(hourBuckets: number[]): { fromHour: number; toHour: number; count: number } | null {
  if (hourBuckets.length !== 24) return null;
  let best: { fromHour: number; toHour: number; count: number } | null = null;
  for (let h = 0; h < 24; h++) {
    const count = (hourBuckets[h] ?? 0) + (hourBuckets[(h + 1) % 24] ?? 0);
    if (count > 0 && (!best || count > best.count)) best = { fromHour: h, toHour: (h + 2) % 24, count };
  }
  return best;
}

/** "Most urges between 21:00 and 23:00 (9 of 14)." – from 24 hourly buckets of logged urges. */
export function urgeWindowPattern(hourBuckets: number[]): Pattern | null {
  const total = hourBuckets.reduce((a, b) => a + b, 0);
  if (total < PATTERN_THRESHOLDS.urgesMin) return null;
  const window = twoHourPeak(hourBuckets);
  if (!window || window.count / total < PATTERN_THRESHOLDS.urgeWindowMinShare) return null;
  // The suggestion sits half an hour before the window opens.
  const minute = ((window.fromHour * 60 - 30) % 1440 + 1440) % 1440;
  return {
    id: "urge-window",
    sentence: `Most urges between ${pad(window.fromHour)} and ${pad(window.toHour)} (${window.count} of ${total}).`,
    numerator: window.count,
    denominator: total,
    suggestion: { kind: "reminder", minute, label: `Daily reminder at ${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}, before the window` },
  };
}

export interface PatternInput {
  periods: PeriodResult[];
  /** 24 hourly buckets of logged urges (quit habits); omit for other kinds. */
  urgeHours?: number[];
}

/** At most three sentences, strongest evidence first. Returns [] until there is enough data. */
export function patternsFor(input: PatternInput): Pattern[] {
  const found = [missedWeekdayPattern(input.periods), unloggedWeekdayPattern(input.periods), input.urgeHours ? urgeWindowPattern(input.urgeHours) : null].filter((p): p is Pattern => p !== null);
  return found.sort((a, b) => b.numerator / b.denominator - a.numerator / a.denominator).slice(0, 3);
}

export { plural as patternPlural };
