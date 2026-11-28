import { describe, expect, it } from "vitest";
import { evaluateHabit } from "../src/engine.js";
import type { EngineEntry, RuleVersion } from "../src/entries.js";
import type { EntryType } from "../src/entries.js";
import { applyEntryOptimistically, removeEntryOptimistically } from "../src/optimistic.js";
import type { HabitRule } from "../src/rules.js";

const BERLIN = { timezone: "Europe/Berlin", weekStart: 1 };
const NOW = new Date("2026-11-26T12:00:00Z"); // Thursday 2026-11-26, 13:00 Berlin

let seq = 0;
const entry = (entryType: EntryType, localDate: string, value: number | null = null): EngineEntry => ({ id: `e${++seq}`, entryType, localDate, value, isLate: false });
const version = (rule: HabitRule, effectiveFrom: string): RuleVersion => ({ version: 1, effectiveFrom, rule });

/** The optimistic result must equal what the full engine says once the entry is in the record. */
function expectSameAsEngine(kind: HabitRule["kind"], rule: HabitRule, before: EngineEntry[], added: EngineEntry) {
  const was = evaluateHabit({ kind, ruleVersions: [version(rule, "2026-11-23")], entries: before, settings: BERLIN, now: NOW });
  const current = was.current!;
  const periodEntries = before.filter((e) => e.localDate >= current.start && e.localDate <= current.end);
  const optimistic = applyEntryOptimistically(current, rule, periodEntries, added);
  const after = evaluateHabit({ kind, ruleVersions: [version(rule, "2026-11-23")], entries: [...before, added], settings: BERLIN, now: NOW });
  expect(optimistic.state).toBe(after.current!.state);
  expect(optimistic.progress).toEqual(after.current!.progress);
  // And undo brings the previous state back.
  const undone = removeEntryOptimistically(optimistic, rule, [...periodEntries, added], added.id);
  expect(undone.state).toBe(current.state);
  expect(undone.progress).toEqual(current.progress);
}

describe("optimistic check-ins mirror the engine", () => {
  it("quit: kept → met, broke → missed", () => {
    const rule: HabitRule = { kind: "quit", statement: "No X", breakDefinition: "Opening X" };
    expectSameAsEngine("quit", rule, [], entry("quit_kept", "2026-11-26"));
    expectSameAsEngine("quit", rule, [], entry("quit_broke", "2026-11-26"));
  });

  it("build boolean: done → full target, skip → missed", () => {
    const rule: HabitRule = { kind: "build", action: "read", schedule: { type: "daily" }, measure: { type: "boolean" } };
    expectSameAsEngine("build", rule, [], entry("build_done", "2026-11-26"));
    expectSameAsEngine("build", rule, [], entry("build_skip", "2026-11-26"));
  });

  it("build with minimum and target: amounts add up across entries", () => {
    const rule: HabitRule = { kind: "build", action: "walk", schedule: { type: "daily" }, measure: { type: "duration", minimum: 10, target: 20 } };
    expectSameAsEngine("build", rule, [], entry("build_done", "2026-11-26", 10)); // met (minimum)
    expectSameAsEngine("build", rule, [entry("build_done", "2026-11-26", 10)], entry("build_done", "2026-11-26", 10)); // met_full
    expectSameAsEngine("build", rule, [], entry("build_done", "2026-11-26", 5)); // still pending
  });

  it("build weekly (3 days): a done day counts once per day", () => {
    const rule: HabitRule = { kind: "build", action: "train", schedule: { type: "weekly", targetDays: 3 }, measure: { type: "boolean" } };
    const before = [entry("build_done", "2026-11-23"), entry("build_done", "2026-11-24")];
    expectSameAsEngine("build", rule, before, entry("build_done", "2026-11-26")); // third day → met
    expectSameAsEngine("build", rule, before, entry("build_done", "2026-11-24")); // same day again → still pending
  });

  it("reduce: events accumulate, over the limit is final, a confirmed total under the limit is met", () => {
    const rule: HabitRule = { kind: "reduce", behavior: "coffees", limit: { measure: "count", max: 2 }, period: "day" };
    expectSameAsEngine("reduce", rule, [], entry("reduce_event", "2026-11-26", 1)); // pending, 1 recorded
    expectSameAsEngine("reduce", rule, [entry("reduce_event", "2026-11-26", 2)], entry("reduce_event", "2026-11-26", 1)); // over → missed
    expectSameAsEngine("reduce", rule, [entry("reduce_event", "2026-11-26", 1)], entry("reduce_close", "2026-11-26", 2)); // confirmed ≤ limit → met
    expectSameAsEngine("reduce", rule, [], entry("reduce_close", "2026-11-26", 3)); // confirmed over → missed
  });
});
