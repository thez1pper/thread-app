import { describe, expect, it } from "vitest";
import { evaluateHabit } from "../src/engine.js";
import type { EngineEntry, EntryType } from "../src/entries.js";
import { countsSentence, hourHistogram, peakWindow, rateText, weekRangeOf, weekdayBreakdown, weeklySeries } from "../src/review.js";
import type { HabitRule } from "../src/rules.js";

const BERLIN = { timezone: "Europe/Berlin", weekStart: 1 };
const NOW = new Date("2026-11-26T12:00:00Z"); // Thu
let seq = 0;
const entry = (entryType: EntryType, localDate: string, value: number | null = null): EngineEntry => ({ id: `e${++seq}`, entryType, localDate, value, isLate: false });
const rule: HabitRule = { kind: "build", action: "write", schedule: { type: "daily" }, measure: { type: "duration", minimum: 5, target: 20 } };

describe("weekly series and sentences", () => {
  const ev = evaluateHabit({
    kind: "build",
    ruleVersions: [{ version: 1, effectiveFrom: "2026-11-09", rule }],
    entries: [
      entry("build_done", "2026-11-09", 20),
      entry("build_done", "2026-11-10", 10),
      entry("build_skip", "2026-11-11"),
      // 12–15 not logged
      entry("build_done", "2026-11-16", 25),
      entry("build_done", "2026-11-18", 5),
      entry("build_done", "2026-11-23", 20),
      entry("build_done", "2026-11-25", 20),
    ],
    settings: BERLIN,
    now: NOW,
  });

  it("buckets periods into planning weeks, oldest first", () => {
    const series = weeklySeries(ev, 3, 1);
    expect(series.map((w) => w.weekStart)).toEqual(["2026-11-09", "2026-11-16", "2026-11-23"]);
    expect(series[0]).toMatchObject({ scheduled: 7, met: 2, metFull: 1, missed: 1, notLogged: 4, pending: 0 });
    expect(series[1]).toMatchObject({ scheduled: 7, met: 2, metFull: 1, missed: 0, notLogged: 5 });
    expect(series[2]).toMatchObject({ scheduled: 4, met: 2, metFull: 2, notLogged: 1, pending: 1 });
  });

  it("names the denominator and never hides missing data", () => {
    const [w1, , w3] = weeklySeries(ev, 3, 1);
    expect(countsSentence(w1!, "day")).toBe("2 of 7 scheduled days met · 1 at full target · 1 missed · 4 not logged");
    expect(countsSentence(w3!, "day")).toBe("2 of 3 scheduled days met · 1 not logged · 1 still open");
    expect(rateText(w1!)).toBe("29% of 7 closed periods (not logged counts as not met)");
    expect(rateText({ scheduled: 1, met: 0, metFull: 0, missed: 0, notLogged: 0, pending: 1 })).toBeNull();
  });

  it("breaks closed day periods down by weekday", () => {
    const wd = weekdayBreakdown(ev);
    expect(wd[1]).toMatchObject({ weekday: 1, scheduled: 3, met: 3 }); // Mondays 9, 16, 23 all met
    expect(wd[3]).toMatchObject({ weekday: 3, scheduled: 3, met: 2, missed: 1 }); // Wed 11 skip, 18 min, 25 full
    expect(wd[4]).toMatchObject({ weekday: 4, scheduled: 2, notLogged: 2 }); // Thu 12, 19 (26 pending excluded)
  });

  it("computes week ranges from any date", () => {
    expect(weekRangeOf("2026-11-26", 1)).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(weekRangeOf("2026-11-29", 0)).toEqual({ from: "2026-11-29", to: "2026-12-05" });
  });
});

describe("hour histogram", () => {
  it("counts instants per planning hour and finds the densest window", () => {
    const h = hourHistogram(
      [new Date("2026-11-25T21:30:00Z"), new Date("2026-11-25T22:10:00Z"), new Date("2026-11-24T22:40:00Z"), new Date("2026-11-26T06:00:00Z")],
      "Europe/Berlin",
    );
    expect(h[22]).toBe(1); // 22:30 CET
    expect(h[23]).toBe(2); // 23:10 and 23:40 CET
    expect(h[7]).toBe(1);
    expect(peakWindow(h)).toEqual({ fromHour: 21, toHour: 0, count: 3 });
    expect(peakWindow(new Array(24).fill(0))).toBeNull();
  });
});
