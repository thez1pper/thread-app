import { describe, expect, it } from "vitest";
import { evaluateHabit, isLateEntry, ruleVersionOn, type PeriodResult } from "../src/engine.js";
import { planningDateOf, planningMinuteOf } from "../src/planning-day.js";
import type { EngineEntry, RuleVersion } from "../src/entries.js";
import type { EntryType } from "../src/entries.js";
import type { HabitRule } from "../src/rules.js";

const BERLIN = { timezone: "Europe/Berlin", weekStart: 1 };
// Thursday 2026-11-26, 13:00 in Berlin.
const NOW = new Date("2026-11-26T12:00:00Z");

let seq = 0;
function entry(entryType: EntryType, localDate: string, value: number | null = null, extra: Partial<EngineEntry> = {}): EngineEntry {
  seq += 1;
  return { id: `e${seq}`, entryType, localDate, value, isLate: false, ...extra };
}
function version(rule: HabitRule, effectiveFrom: string, v = 1): RuleVersion {
  return { version: v, effectiveFrom, rule };
}
function stateByDate(periods: PeriodResult[]): Record<string, string> {
  return Object.fromEntries(periods.map((p) => [p.start, p.state]));
}

const dailyWriting: HabitRule = {
  kind: "build",
  action: "write",
  schedule: { type: "daily" },
  measure: { type: "duration", minimum: 5, target: 20 },
};

describe("build – daily with minimum and full target", () => {
  const ev = evaluateHabit({
    kind: "build",
    ruleVersions: [version(dailyWriting, "2026-11-20")],
    entries: [
      entry("build_done", "2026-11-20", 20),
      entry("build_done", "2026-11-21", 12),
      // 22: nothing
      entry("build_skip", "2026-11-23"),
      entry("build_done", "2026-11-24", 10),
      entry("build_done", "2026-11-24", 15), // two entries sum to 25
      entry("build_done", "2026-11-25", 7),
      // 26 (today): nothing yet
    ],
    settings: BERLIN,
    now: NOW,
  });

  it("derives the four closed states plus pending for today", () => {
    expect(stateByDate(ev.periods)).toEqual({
      "2026-11-20": "met_full",
      "2026-11-21": "met",
      "2026-11-22": "not_logged",
      "2026-11-23": "missed",
      "2026-11-24": "met_full",
      "2026-11-25": "met",
      "2026-11-26": "pending",
    });
    expect(ev.today).toBe("2026-11-26");
    expect(ev.current?.state).toBe("pending");
  });

  it("12 minutes meets the 5-minute minimum but not the 20-minute target", () => {
    const p = ev.periods.find((x) => x.start === "2026-11-21")!;
    expect(p.progress).toMatchObject({ kind: "build", value: 12, minimum: 5, target: 20 });
    expect(p.state).toBe("met");
  });

  it("tracks participation and full-target streaks separately", () => {
    expect(ev.streaks.participation).toBe(2); // 24, 25 (today pending is skipped, 23 missed breaks)
    expect(ev.streaks.full).toBe(0); // 25 was met, not full → full streak broken
    expect(ev.streaks.bestParticipation).toBe(2);
    expect(ev.streaks.bestFull).toBe(1);
  });

  it("counts states with the scheduled denominator and never hides missing data", () => {
    expect(ev.allCounts).toEqual({ scheduled: 7, met: 4, metFull: 2, missed: 1, notLogged: 1, pending: 1 });
  });

  it("a logged entry on the current day makes it met immediately (definitive), not pending", () => {
    const withToday = evaluateHabit({
      kind: "build",
      ruleVersions: [version(dailyWriting, "2026-11-24")],
      entries: [entry("build_done", "2026-11-24", 20), entry("build_done", "2026-11-25", 20), entry("build_done", "2026-11-26", 6)],
      settings: BERLIN,
      now: NOW,
    });
    expect(withToday.current?.state).toBe("met");
    expect(withToday.streaks.participation).toBe(3);
    expect(withToday.streaks.full).toBe(0);
  });

  it("'Not today' on the current day is a confirmed miss", () => {
    const skippedToday = evaluateHabit({
      kind: "build",
      ruleVersions: [version(dailyWriting, "2026-11-25")],
      entries: [entry("build_done", "2026-11-25", 20), entry("build_skip", "2026-11-26")],
      settings: BERLIN,
      now: NOW,
    });
    expect(skippedToday.current?.state).toBe("missed");
    expect(skippedToday.streaks.participation).toBe(0);
  });
});

describe("build – weekday schedule", () => {
  it("does not break streaks on unscheduled days and has no current period on an unscheduled day", () => {
    const ev = evaluateHabit({
      kind: "build",
      ruleVersions: [version({ ...dailyWriting, schedule: { type: "weekdays", days: [1, 3, 5] } }, "2026-11-16")],
      entries: [
        entry("build_done", "2026-11-16", 20), // Mon
        entry("build_done", "2026-11-18", 20), // Wed
        entry("build_done", "2026-11-20", 20), // Fri
        entry("build_done", "2026-11-23", 20), // Mon
        entry("build_done", "2026-11-25", 20), // Wed
        entry("build_done", "2026-11-17", 20), // Tue – unscheduled, ignored for periods
      ],
      settings: BERLIN,
      now: NOW, // Thursday
    });
    expect(ev.periods.map((p) => p.start)).toEqual(["2026-11-16", "2026-11-18", "2026-11-20", "2026-11-23", "2026-11-25"]);
    expect(ev.current).toBeNull();
    expect(ev.streaks.participation).toBe(5);
    expect(ev.streaks.full).toBe(5);
  });
});

describe("build – flexible weekly target", () => {
  const weeklyReading: HabitRule = {
    kind: "build",
    action: "read",
    schedule: { type: "weekly", targetDays: 3 },
    measure: { type: "boolean" },
  };

  it("requires three distinct dates; two entries on one day count once", () => {
    const ev = evaluateHabit({
      kind: "build",
      ruleVersions: [version(weeklyReading, "2026-11-09")],
      entries: [
        // week 09–15: only two distinct days (one logged twice) → missed
        entry("build_done", "2026-11-10"),
        entry("build_done", "2026-11-10"),
        entry("build_done", "2026-11-12"),
        // week 16–22: three distinct days → met (full, boolean)
        entry("build_done", "2026-11-17"),
        entry("build_done", "2026-11-19"),
        entry("build_done", "2026-11-21"),
        // week 23–29 (current): two days so far → pending
        entry("build_done", "2026-11-24"),
        entry("build_done", "2026-11-25"),
      ],
      settings: BERLIN,
      now: NOW,
    });
    expect(ev.periods.map((p) => [p.start, p.end, p.state])).toEqual([
      ["2026-11-09", "2026-11-15", "missed"],
      ["2026-11-16", "2026-11-22", "met_full"],
      ["2026-11-23", "2026-11-29", "pending"],
    ]);
    expect(ev.periods[0]!.progress).toMatchObject({ targetDays: 3, metDays: 2 });
    expect(ev.streaks.participation).toBe(1);
    expect(ev.current?.start).toBe("2026-11-23");
  });

  it("a week without any entry is not logged, and a met week is definitive before it ends", () => {
    const ev = evaluateHabit({
      kind: "build",
      ruleVersions: [version(weeklyReading, "2026-11-09")],
      entries: [entry("build_done", "2026-11-23"), entry("build_done", "2026-11-24"), entry("build_done", "2026-11-25")],
      settings: BERLIN,
      now: NOW,
    });
    expect(ev.periods.map((p) => p.state)).toEqual(["not_logged", "not_logged", "met_full"]);
    expect(ev.streaks.participation).toBe(1);
  });

  it("respects a Sunday week start", () => {
    const ev = evaluateHabit({
      kind: "build",
      ruleVersions: [version(weeklyReading, "2026-11-22")],
      entries: [entry("build_done", "2026-11-22"), entry("build_done", "2026-11-23"), entry("build_done", "2026-11-24")],
      settings: { timezone: "Europe/Berlin", weekStart: 0 },
      now: NOW,
    });
    expect(ev.periods.map((p) => [p.start, p.end, p.state])).toEqual([["2026-11-22", "2026-11-28", "met_full"]]);
  });
});

describe("reduce", () => {
  const scrolling: HabitRule = { kind: "reduce", behavior: "scrolling", limit: { measure: "duration", max: 30 }, period: "day" };

  it("needs a confirmed total for credit, marks overshoot immediately and keeps it", () => {
    const ev = evaluateHabit({
      kind: "reduce",
      ruleVersions: [version(scrolling, "2026-11-22")],
      entries: [
        entry("reduce_event", "2026-11-22", 10), // no close → not logged
        entry("reduce_event", "2026-11-23", 10),
        entry("reduce_event", "2026-11-23", 15),
        entry("reduce_close", "2026-11-23", 25), // confirmed under limit → met
        entry("reduce_event", "2026-11-24", 20),
        entry("reduce_event", "2026-11-24", 15), // 35 > 30 → missed even without close
        entry("reduce_close", "2026-11-25", 0), // confirmed zero → met
        entry("reduce_event", "2026-11-26", 12), // today, unconfirmed → pending
      ],
      settings: BERLIN,
      now: NOW,
    });
    expect(stateByDate(ev.periods)).toEqual({
      "2026-11-22": "not_logged",
      "2026-11-23": "met",
      "2026-11-24": "missed",
      "2026-11-25": "met",
      "2026-11-26": "pending",
    });
    expect(ev.periods.find((p) => p.start === "2026-11-24")!.progress).toMatchObject({ eventsTotal: 35, confirmedTotal: null, over: true });
    expect(ev.streaks.participation).toBe(1);
  });

  it("confirmed total below the logged events is raised to the events total", () => {
    const ev = evaluateHabit({
      kind: "reduce",
      ruleVersions: [version(scrolling, "2026-11-25")],
      entries: [entry("reduce_event", "2026-11-25", 25), entry("reduce_event", "2026-11-25", 10), entry("reduce_close", "2026-11-25", 20)],
      settings: BERLIN,
      now: NOW,
    });
    expect(ev.periods[0]!.progress).toMatchObject({ eventsTotal: 35, confirmedTotal: 35, over: true });
    expect(ev.periods[0]!.state).toBe("missed");
  });

  it("a week over its limit stays missed even when the following week is met", () => {
    const weekly: HabitRule = { ...scrolling, period: "week", limit: { measure: "duration", max: 120 } };
    const ev = evaluateHabit({
      kind: "reduce",
      ruleVersions: [version(weekly, "2026-11-09")],
      entries: [
        entry("reduce_event", "2026-11-10", 70),
        entry("reduce_event", "2026-11-13", 60), // 130 > 120
        entry("reduce_close", "2026-11-15", 130),
        entry("reduce_event", "2026-11-17", 40),
        entry("reduce_close", "2026-11-22", 90), // next week met
        entry("reduce_event", "2026-11-24", 30), // current week pending
      ],
      settings: BERLIN,
      now: NOW,
    });
    expect(ev.periods.map((p) => [p.start, p.state])).toEqual([
      ["2026-11-09", "missed"],
      ["2026-11-16", "met"],
      ["2026-11-23", "pending"],
    ]);
    expect(ev.streaks.participation).toBe(1);
    expect(ev.allCounts.missed).toBe(1);
  });
});

describe("quit", () => {
  const rule: HabitRule = { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" };

  it("an unlogged day is never kept; a break resets the streak while the record stays", () => {
    const kept = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => entry("quit_kept", `2026-11-${String(from + i).padStart(2, "0")}`));
    const ev = evaluateHabit({
      kind: "quit",
      ruleVersions: [version(rule, "2026-11-01")],
      entries: [
        ...kept(1, 10), // 10 days
        entry("quit_broke", "2026-11-11"),
        ...kept(12, 14), // 3 days
        // 15: not logged
        ...kept(16, 25), // 10 days
        // 26 (today): pending
      ],
      settings: BERLIN,
      now: NOW,
    });
    const s = stateByDate(ev.periods);
    expect(s["2026-11-11"]).toBe("missed");
    expect(s["2026-11-15"]).toBe("not_logged");
    expect(s["2026-11-26"]).toBe("pending");
    expect(ev.streaks.participation).toBe(10);
    expect(ev.streaks.bestParticipation).toBe(10);
    expect(ev.allCounts).toEqual({ scheduled: 26, met: 23, metFull: 0, missed: 1, notLogged: 1, pending: 1 });
  });

  it("kept and broke on the same day resolve to broke; a kept check-in today counts now", () => {
    const ev = evaluateHabit({
      kind: "quit",
      ruleVersions: [version(rule, "2026-11-24")],
      entries: [entry("quit_kept", "2026-11-24"), entry("quit_broke", "2026-11-24"), entry("quit_kept", "2026-11-25"), entry("quit_kept", "2026-11-26")],
      settings: BERLIN,
      now: NOW,
    });
    expect(ev.periods.map((p) => p.state)).toEqual(["missed", "met", "met"]);
    expect(ev.streaks.participation).toBe(2);
  });
});

describe("rule versions and corrections", () => {
  it("applies rule changes prospectively; last week keeps its old evaluation", () => {
    const v1 = version(dailyWriting, "2026-11-20", 1);
    const v2 = version({ ...dailyWriting, measure: { type: "duration", minimum: 5, target: 30 } }, "2026-11-24", 2);
    const ev = evaluateHabit({
      kind: "build",
      ruleVersions: [v2, v1],
      entries: [entry("build_done", "2026-11-22", 25), entry("build_done", "2026-11-25", 25)],
      settings: BERLIN,
      now: NOW,
    });
    const d22 = ev.periods.find((p) => p.start === "2026-11-22")!;
    const d25 = ev.periods.find((p) => p.start === "2026-11-25")!;
    expect([d22.ruleVersion, d22.state]).toEqual([1, "met_full"]);
    expect([d25.ruleVersion, d25.state]).toEqual([2, "met"]);
    expect(ruleVersionOn([v1, v2], "2026-11-23")?.version).toBe(1);
    expect(ruleVersionOn([v1, v2], "2026-11-24")?.version).toBe(2);
  });

  it("a version switch from daily to weekly cuts the week at the switch date", () => {
    const daily = version(dailyWriting, "2026-11-16", 1);
    const weekly = version({ ...dailyWriting, schedule: { type: "weekly", targetDays: 2 } }, "2026-11-19", 2);
    const ev = evaluateHabit({ kind: "build", ruleVersions: [daily, weekly], entries: [], settings: BERLIN, now: NOW });
    expect(ev.periods.map((p) => [p.scope, p.start, p.end])).toEqual([
      ["day", "2026-11-16", "2026-11-16"],
      ["day", "2026-11-17", "2026-11-17"],
      ["day", "2026-11-18", "2026-11-18"],
      ["week", "2026-11-19", "2026-11-22"],
      ["week", "2026-11-23", "2026-11-29"],
    ]);
  });

  it("ignores deleted and future entries, and nothing exists before the first version", () => {
    const ev = evaluateHabit({
      kind: "build",
      ruleVersions: [version(dailyWriting, "2026-11-24")],
      entries: [
        entry("build_done", "2026-11-20", 20), // before start
        entry("build_done", "2026-11-24", 20, { deletedAt: "2026-11-24T20:00:00Z" }),
        entry("build_done", "2026-11-27", 20), // future
        entry("quit_kept", "2026-11-25"), // wrong kind
      ],
      settings: BERLIN,
      now: NOW,
    });
    expect(ev.periods.map((p) => [p.start, p.state])).toEqual([
      ["2026-11-24", "not_logged"],
      ["2026-11-25", "not_logged"],
      ["2026-11-26", "pending"],
    ]);
  });

  it("a late entry for yesterday restores the streak and is flagged", () => {
    const ev = evaluateHabit({
      kind: "build",
      ruleVersions: [version(dailyWriting, "2026-11-24")],
      entries: [entry("build_done", "2026-11-24", 20), entry("build_done", "2026-11-25", 20, { isLate: true })],
      settings: BERLIN,
      now: NOW,
    });
    expect(ev.streaks.participation).toBe(2);
    expect(ev.periods.find((p) => p.start === "2026-11-25")!.hasLateEntries).toBe(true);
  });
});

describe("archived habits", () => {
  const rule = version({ kind: "quit", statement: "x", breakDefinition: "y" }, "2026-11-20");

  it("stop at the archive date; an unlogged archive day is not added to the record", () => {
    const ev = evaluateHabit({
      kind: "quit",
      ruleVersions: [rule],
      entries: [entry("quit_kept", "2026-11-20"), entry("quit_kept", "2026-11-21")],
      settings: BERLIN,
      now: NOW,
      until: "2026-11-22",
    });
    expect(ev.periods.map((p) => [p.start, p.state])).toEqual([
      ["2026-11-20", "met"],
      ["2026-11-21", "met"],
    ]);
    expect(ev.current).toBeNull();
    expect(ev.allCounts.scheduled).toBe(2);
    expect(ev.streaks.participation).toBe(2);
  });

  it("keep a check-in made on the archive day, and earlier unlogged days stay unlogged", () => {
    const ev = evaluateHabit({
      kind: "quit",
      ruleVersions: [rule],
      entries: [entry("quit_kept", "2026-11-20"), entry("quit_kept", "2026-11-22")],
      settings: BERLIN,
      now: NOW,
      until: "2026-11-22",
    });
    expect(ev.periods.map((p) => [p.start, p.state])).toEqual([
      ["2026-11-20", "met"],
      ["2026-11-21", "not_logged"],
      ["2026-11-22", "met"],
    ]);
  });

  it("archived today: today's pending period disappears and nothing is current", () => {
    const ev = evaluateHabit({ kind: "quit", ruleVersions: [rule], entries: [entry("quit_kept", "2026-11-25")], settings: BERLIN, now: NOW, until: "2026-11-26" });
    expect(ev.periods[ev.periods.length - 1]).toMatchObject({ start: "2026-11-25", state: "met" });
    expect(ev.current).toBeNull();
  });
});

describe("pauses", () => {
  const quitRule = version({ kind: "quit", statement: "x", breakDefinition: "y" }, "2026-11-16");

  it("removes paused days from the schedule so they neither break nor extend a streak", () => {
    const ev = evaluateHabit({
      kind: "quit",
      ruleVersions: [quitRule],
      entries: [entry("quit_kept", "2026-11-16"), entry("quit_kept", "2026-11-17"), entry("quit_kept", "2026-11-21"), entry("quit_kept", "2026-11-22"), entry("quit_kept", "2026-11-23"), entry("quit_kept", "2026-11-24"), entry("quit_kept", "2026-11-25")],
      settings: BERLIN,
      now: NOW,
      pauses: [{ from: "2026-11-18", to: "2026-11-20" }],
    });
    expect(ev.periods.map((p) => p.start)).toEqual(["2026-11-16", "2026-11-17", "2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"]);
    expect(ev.streaks.participation).toBe(7);
    expect(ev.allCounts.notLogged).toBe(0);
    expect(ev.pausedDays).toBe(3);
    expect(ev.pausedUntil).toBeNull();
    expect(ev.current?.start).toBe("2026-11-26");
  });

  it("has no current period while paused today and reports the pause end", () => {
    const ev = evaluateHabit({ kind: "quit", ruleVersions: [quitRule], entries: [], settings: BERLIN, now: NOW, pauses: [{ from: "2026-11-25", to: "2026-11-30" }] });
    expect(ev.current).toBeNull();
    expect(ev.pausedUntil).toBe("2026-11-30");
    // Future paused days are not counted yet.
    expect(ev.pausedDays).toBe(2);
  });

  it("drops a week only when every day of it is paused; a partial pause keeps the full target", () => {
    const weekly = version({ kind: "build", action: "train", schedule: { type: "weekly", targetDays: 3 }, measure: { type: "boolean" } }, "2026-11-09");
    const fullWeek = evaluateHabit({ kind: "build", ruleVersions: [weekly], entries: [], settings: BERLIN, now: NOW, pauses: [{ from: "2026-11-09", to: "2026-11-15" }] });
    expect(fullWeek.periods.map((p) => p.start)).toEqual(["2026-11-16", "2026-11-23"]);
    const partial = evaluateHabit({
      kind: "build",
      ruleVersions: [weekly],
      entries: [entry("build_done", "2026-11-13"), entry("build_done", "2026-11-14"), entry("build_done", "2026-11-15")],
      settings: BERLIN,
      now: NOW,
      pauses: [{ from: "2026-11-09", to: "2026-11-12" }],
    });
    expect(partial.periods[0]).toMatchObject({ start: "2026-11-09", state: "met_full" });
  });

  it("counts paused days only inside the requested range", () => {
    const ev = evaluateHabit({ kind: "quit", ruleVersions: [quitRule], entries: [], settings: BERLIN, now: NOW, pauses: [{ from: "2026-11-18", to: "2026-11-24" }], range: { from: "2026-11-23", to: "2026-11-29" } });
    expect(ev.pausedDays).toBe(2);
  });
});

describe("day start after midnight", () => {
  const lateNight = new Date("2026-11-28T00:30:00Z"); // 01:30 Berlin on the calendar night of Nov 27→28
  const night = { ...BERLIN, dayStartMinute: 240 };
  const rule = version({ kind: "quit", statement: "x", breakDefinition: "y" }, "2026-11-20");

  it("keeps the planning day until the configured hour", () => {
    expect(planningDateOf(lateNight, BERLIN)).toBe("2026-11-28");
    expect(planningDateOf(lateNight, night)).toBe("2026-11-27");
    expect(planningMinuteOf(lateNight, BERLIN)).toBe(90);
    expect(planningMinuteOf(lateNight, night)).toBe(1440 + 90);
    expect(planningDateOf(new Date("2026-11-28T03:00:00Z"), night)).toBe("2026-11-28"); // 04:00 Berlin
  });

  it("evaluates and dates entries by the planning day", () => {
    const ev = evaluateHabit({ kind: "quit", ruleVersions: [rule], entries: [entry("quit_kept", "2026-11-27")], settings: night, now: lateNight });
    expect(ev.today).toBe("2026-11-27");
    expect(ev.current).toMatchObject({ start: "2026-11-27", state: "met" });
    const quit: HabitRule = { kind: "quit", statement: "x", breakDefinition: "y" };
    expect(isLateEntry(quit, "2026-11-27", lateNight, night)).toBe(false);
    expect(isLateEntry(quit, "2026-11-27", lateNight, BERLIN)).toBe(true);
  });
});

describe("isLateEntry", () => {
  it("judges lateness by period close in the planning time zone", () => {
    expect(isLateEntry(dailyWriting, "2026-11-24", new Date("2026-11-24T22:59:00Z"), BERLIN)).toBe(false); // 23:59 CET same day
    expect(isLateEntry(dailyWriting, "2026-11-24", new Date("2026-11-24T23:00:00Z"), BERLIN)).toBe(true); // 00:00 CET next day
    const weekly: HabitRule = { ...dailyWriting, schedule: { type: "weekly", targetDays: 3 } };
    expect(isLateEntry(weekly, "2026-11-17", new Date("2026-11-21T12:00:00Z"), BERLIN)).toBe(false); // same week
    expect(isLateEntry(weekly, "2026-11-17", new Date("2026-11-23T12:00:00Z"), BERLIN)).toBe(true); // after Sunday 22nd
  });
});

describe("planning time zone", () => {
  it("evaluates 'today' per owner time zone", () => {
    const now = new Date("2026-11-26T02:00:00Z");
    const berlin = evaluateHabit({ kind: "quit", ruleVersions: [version({ kind: "quit", statement: "x", breakDefinition: "y" }, "2026-11-20")], entries: [], settings: BERLIN, now });
    const la = evaluateHabit({
      kind: "quit",
      ruleVersions: [version({ kind: "quit", statement: "x", breakDefinition: "y" }, "2026-11-20")],
      entries: [],
      settings: { timezone: "America/Los_Angeles", weekStart: 1 },
      now,
    });
    expect(berlin.today).toBe("2026-11-26");
    expect(la.today).toBe("2026-11-25");
    expect(berlin.periods.length).toBe(la.periods.length + 1);
  });
});
