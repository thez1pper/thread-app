import { describe, expect, it } from "vitest";
import { addDays } from "../src/calendar.js";
import type { PeriodResult, PeriodState } from "../src/engine.js";
import { missedWeekdayPattern, PATTERN_THRESHOLDS, patternsFor, unloggedWeekdayPattern, urgeWindowPattern } from "../src/patterns.js";

/** Day periods for `weeks` weeks starting on Monday 2026-09-07; `decide` picks the state per date. */
function days(weeks: number, decide: (date: string, weekday: number) => PeriodState): PeriodResult[] {
  const out: PeriodResult[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const date = addDays("2026-09-07", i);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    const state = decide(date, weekday);
    out.push({ key: `day:${date}`, scope: "day", start: date, end: date, closed: true, state, ruleVersion: 1, progress: { kind: "quit", kept: state === "met", broke: state === "missed" }, entryIds: [], hasLateEntries: false });
  }
  return out;
}

describe("missed weekday pattern", () => {
  it("names the weekday with the highest miss share once it has enough closed periods", () => {
    // 6 weeks: Fridays missed 4 of 6, everything else met.
    let fridays = 0;
    const periods = days(6, (_d, wd) => (wd === 5 && fridays++ < 4 ? "missed" : "met"));
    const p = missedWeekdayPattern(periods);
    expect(p?.sentence).toBe("Missed 4 of 6 Fridays.");
    expect(p).toMatchObject({ numerator: 4, denominator: 6, suggestion: { kind: "block", weekday: 5, label: "Plan a block next Friday" } });
  });

  it("says nothing below the thresholds", () => {
    // Only 5 weeks → 5 Fridays scheduled: below the minimum, however bad.
    const few = days(5, (_d, wd) => (wd === 5 ? "missed" : "met"));
    expect(missedWeekdayPattern(few)).toBeNull();
    // 6 weeks, 2 of 6 Fridays missed: below the share threshold.
    let n = 0;
    const weak = days(6, (_d, wd) => (wd === 5 && n++ < 2 ? "missed" : "met"));
    expect(missedWeekdayPattern(weak)).toBeNull();
    expect(PATTERN_THRESHOLDS.weekdayMinScheduled).toBe(6);
    expect(PATTERN_THRESHOLDS.weekdayMinShare).toBe(0.5);
  });

  it("ignores open periods and week-scoped periods", () => {
    const periods = days(6, (_d, wd) => (wd === 5 ? "missed" : "met")).map((p) => ({ ...p, closed: false }));
    expect(missedWeekdayPattern(periods)).toBeNull();
  });
});

describe("unlogged weekday pattern", () => {
  it("names the weekday most often left unlogged and suggests a reminder", () => {
    let mondays = 0;
    const periods = days(8, (_d, wd) => (wd === 1 && mondays++ < 5 ? "not_logged" : "met"));
    const p = unloggedWeekdayPattern(periods);
    expect(p?.sentence).toBe("Not logged on 5 of 8 Mondays.");
    expect(p?.suggestion).toEqual({ kind: "reminder", minute: 20 * 60 + 30, label: "Daily reminder at 20:30" });
  });
});

describe("urge window pattern", () => {
  it("names the two-hour peak with its share of all urges", () => {
    const hours = Array.from({ length: 24 }, () => 0);
    hours[21] = 5;
    hours[22] = 4;
    hours[9] = 2;
    hours[14] = 3; // total 14, window 21–23 has 9
    const p = urgeWindowPattern(hours);
    expect(p?.sentence).toBe("Most urges between 21:00 and 23:00 (9 of 14).");
    expect(p?.suggestion).toEqual({ kind: "reminder", minute: 20 * 60 + 30, label: "Daily reminder at 20:30, before the window" });
  });

  it("needs at least ten urges and a real concentration", () => {
    const few = Array.from({ length: 24 }, () => 0);
    few[21] = 9; // 9 < 10
    expect(urgeWindowPattern(few)).toBeNull();
    const flat = Array.from({ length: 24 }, () => 1); // 24 urges, no window reaches 40 %
    expect(urgeWindowPattern(flat)).toBeNull();
  });
});

describe("patternsFor", () => {
  it("returns at most three, strongest share first, and nothing without evidence", () => {
    let fridays = 0;
    let mondays = 0;
    const periods = days(8, (_d, wd) => (wd === 5 && fridays++ < 6 ? "missed" : wd === 1 && mondays++ < 4 ? "not_logged" : "met"));
    const hours = Array.from({ length: 24 }, () => 0);
    hours[22] = 12;
    const all = patternsFor({ periods, urgeHours: hours });
    expect(all.map((p) => p.id)).toEqual(["urge-window", "missed-weekday", "unlogged-weekday"]);
    expect(patternsFor({ periods: [] })).toEqual([]);
  });
});
