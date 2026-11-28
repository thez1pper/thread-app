// Phase E: pattern sentences with a denominator on the habit page and in the review – and the privacy rule for them.
import type { HabitDetailDto, ReviewDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = FIXED_NOW; // Thu 2026-11-26
const uuid = () => crypto.randomUUID();
const at = (iso: string) => {
  clock = new Date(iso);
};

async function checkin(habitId: string, entryType: string, localDate: string) {
  const res = await t.call("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, entryType, localDate, value: null } });
  if (res.status >= 300) throw new Error(`checkin failed ${res.status}: ${await res.text()}`);
}

let run: string;
let focus: string;

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
  // The server converts urge instants with the owner's time zone, not the machine's.
  expect((await t.call("PUT", "/api/settings", { token, body: { timezone: "Europe/Berlin" } })).status).toBe(200);
  at("2026-10-05T08:00:00Z"); // Monday, seven full weeks before the fixed clock
  run = (await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Run", rule: { kind: "build", action: "run", schedule: { type: "daily" }, measure: { type: "boolean" } } } })).body.id;
  focus = (
    await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "No porn", isPrivate: true, displayLabel: "Focus", rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" } },
    })
  ).body.id;
  // Run: skipped on four of the seven closed Fridays (9 Oct – 20 Nov), done on the other three.
  for (const [d, type] of [
    ["2026-10-09", "build_skip"],
    ["2026-10-16", "build_skip"],
    ["2026-10-23", "build_done"],
    ["2026-10-30", "build_skip"],
    ["2026-11-06", "build_done"],
    ["2026-11-13", "build_skip"],
    ["2026-11-20", "build_done"],
  ] as const) {
    at(`${d}T18:00:00Z`);
    await checkin(run, type, d);
  }
  // Focus: broke on four of seven Saturdays; twelve urges logged between 21:00 and 23:00 Berlin time.
  for (const d of ["2026-10-10", "2026-10-17", "2026-10-31", "2026-11-14"]) {
    at(`${d}T20:00:00Z`);
    await checkin(focus, "quit_broke", d);
  }
  for (let i = 0; i < 12; i++) {
    const day = String(2 + i).padStart(2, "0");
    at(i % 2 === 0 ? `2026-11-${day}T20:15:00Z` : `2026-11-${day}T21:30:00Z`); // 21:15 and 22:30 CET
    const res = await t.call("PUT", `/api/urges/${uuid()}`, { token, body: { habitId: focus, localDate: `2026-11-${day}` } });
    if (res.status >= 300) throw new Error(`urge failed ${res.status}: ${await res.text()}`);
  }
  at(FIXED_NOW.toISOString());
});

afterAll(async () => {
  await t.close();
});

describe("habit page", () => {
  it("names the weekday with the misses and its denominator, with exactly one suggestion", async () => {
    const d = await t.json<HabitDetailDto>("GET", `/api/habits/${run}`, { token });
    expect(d.status).toBe(200);
    const missed = d.body.patterns.find((p) => p.pattern.id === "missed-weekday");
    expect(missed?.pattern.sentence).toBe("Missed 4 of 7 Fridays.");
    expect(missed?.pattern).toMatchObject({ numerator: 4, denominator: 7, suggestion: { kind: "block", weekday: 5 } });
    expect(d.body.patterns.length).toBeLessThanOrEqual(3);
  });

  it("names the urge window of a quit habit from its whole record", async () => {
    const d = await t.json<HabitDetailDto>("GET", `/api/habits/${focus}`, { token });
    const window = d.body.patterns.find((p) => p.pattern.id === "urge-window");
    expect(window?.pattern.sentence).toBe("Most urges between 21:00 and 23:00 (12 of 12).");
    expect(window?.pattern.suggestion).toMatchObject({ kind: "reminder", minute: 20 * 60 + 30 });
    expect(d.body.patterns.find((p) => p.pattern.id === "missed-weekday")?.pattern.sentence).toBe("Missed 4 of 7 Saturdays.");
  });

  it("says nothing before there is evidence", async () => {
    const young = (await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Stretch", rule: { kind: "build", action: "stretch", schedule: { type: "daily" }, measure: { type: "boolean" } } } })).body;
    expect(young.patterns).toEqual([]);
  });
});

describe("review", () => {
  it("carries at most three sentences and never the private name", async () => {
    const hidden = await t.json<ReviewDto>("GET", "/api/review", { token });
    expect(hidden.body.patterns.length).toBeLessThanOrEqual(3);
    expect(hidden.body.patterns.every((p) => p.habitId === run)).toBe(true);
    const shown = await t.json<ReviewDto>("GET", "/api/review?includePrivate=1", { token });
    const text = JSON.stringify(shown.body);
    expect(text).not.toContain("No porn");
    expect(shown.body.patterns.length).toBeLessThanOrEqual(3);
    expect(shown.body.patterns.some((p) => p.habitId === focus && p.habitName === "Focus")).toBe(true);
  });
});
