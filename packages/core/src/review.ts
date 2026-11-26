// Review aggregation: honest counts with named denominators, weekly series, weekday and hour breakdowns.
import { addDays, localDateOf, weekStartOf, weekdayOf, type LocalDate } from "./calendar.js";
import type { Counts, Evaluation, PeriodResult } from "./engine.js";

export function weekRangeOf(date: LocalDate, weekStart: number): { from: LocalDate; to: LocalDate } {
  const from = weekStartOf(date, weekStart);
  return { from, to: addDays(from, 6) };
}

export function emptyCounts(): Counts {
  return { scheduled: 0, met: 0, metFull: 0, missed: 0, notLogged: 0, pending: 0 };
}

export function addCounts(a: Counts, b: Counts): Counts {
  return {
    scheduled: a.scheduled + b.scheduled,
    met: a.met + b.met,
    metFull: a.metFull + b.metFull,
    missed: a.missed + b.missed,
    notLogged: a.notLogged + b.notLogged,
    pending: a.pending + b.pending,
  };
}

export function countPeriods(periods: PeriodResult[]): Counts {
  const c = emptyCounts();
  for (const p of periods) {
    c.scheduled++;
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

export function periodsIn(ev: Evaluation, range: { from: LocalDate; to: LocalDate }): PeriodResult[] {
  return ev.periods.filter((p) => p.end >= range.from && p.start <= range.to);
}

export interface WeekPoint extends Counts {
  weekStart: LocalDate;
}

/** Counts per planning week for the last `weeks` weeks ending in the week of `today`. Oldest first. */
export function weeklySeries(ev: Evaluation, weeks: number, weekStart: number, today: LocalDate = ev.today): WeekPoint[] {
  const lastStart = weekStartOf(today, weekStart);
  const points: WeekPoint[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(lastStart, -7 * i);
    const range = { from: start, to: addDays(start, 6) };
    points.push({ weekStart: start, ...countPeriods(periodsIn(ev, range)) });
  }
  return points;
}

export interface WeekdayPoint extends Counts {
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
}

/** Day-scope periods grouped by weekday (weekly-target habits have no weekday pattern). */
export function weekdayBreakdown(ev: Evaluation): WeekdayPoint[] {
  const out: WeekdayPoint[] = Array.from({ length: 7 }, (_, weekday) => ({ weekday, ...emptyCounts() }));
  for (const p of ev.periods) {
    if (p.scope !== "day" || p.state === "pending") continue;
    const d = out[weekdayOf(p.start)]!;
    d.scheduled++;
    if (p.state === "met") d.met++;
    else if (p.state === "met_full") {
      d.met++;
      d.metFull++;
    } else if (p.state === "missed") d.missed++;
    else d.notLogged++;
  }
  return out;
}

/** 24 buckets: how many of the given instants fall into each planning-hour. */
export function hourHistogram(instants: Date[], timeZone: string): number[] {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", hourCycle: "h23" });
  const buckets = new Array<number>(24).fill(0);
  for (const t of instants) {
    const hour = Number(fmt.formatToParts(t).find((p) => p.type === "hour")?.value ?? "0") % 24;
    buckets[hour]! += 1;
  }
  return buckets;
}

/** The densest 3-hour window of a histogram, or null when empty. */
export function peakWindow(buckets: number[]): { fromHour: number; toHour: number; count: number } | null {
  const total = buckets.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  let best = { fromHour: 0, toHour: 3, count: -1 };
  for (let h = 0; h < 24; h++) {
    const count = buckets[h]! + buckets[(h + 1) % 24]! + buckets[(h + 2) % 24]!;
    if (count > best.count) best = { fromHour: h, toHour: (h + 3) % 24, count };
  }
  return best;
}

/** "2 of 3 scheduled days met · 1 not logged" – always names the denominator. */
export function countsSentence(c: Counts, unit: "day" | "week" | "period" = "period"): string {
  const closed = c.scheduled - c.pending;
  const noun = (n: number) => `${unit}${n === 1 ? "" : "s"}`;
  if (closed === 0) return c.pending > 0 ? `${c.pending} ${noun(c.pending)} still open` : `no scheduled ${noun(0)}`;
  const parts = [`${c.met} of ${closed} scheduled ${noun(closed)} met`];
  if (c.metFull > 0 && c.metFull !== c.met) parts.push(`${c.metFull} at full target`);
  if (c.missed > 0) parts.push(`${c.missed} missed`);
  if (c.notLogged > 0) parts.push(`${c.notLogged} not logged`);
  if (c.pending > 0) parts.push(`${c.pending} still open`);
  return parts.join(" · ");
}

/** Rate with its denominator spelled out, or null when nothing has closed yet. */
export function rateText(c: Counts): string | null {
  const closed = c.scheduled - c.pending;
  if (closed === 0) return null;
  return `${Math.round((c.met / closed) * 100)}% of ${closed} closed period${closed === 1 ? "" : "s"} (not logged counts as not met)`;
}

export function planningHourOf(instant: Date, timeZone: string): number {
  return hourHistogram([instant], timeZone).findIndex((n) => n > 0);
}

export { localDateOf };
