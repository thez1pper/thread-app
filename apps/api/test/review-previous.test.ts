// The review puts last week's totals next to this week's – same denominators, same masking rule.
import type { HabitDetailDto, ReviewDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = new Date("2026-11-19T12:00:00Z"); // Thu of the week before FIXED_NOW's week
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("GET /api/review – previous week totals", () => {
  it("sums the week before with the same rules, and is null when nothing was scheduled then", async () => {
    const habit = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Run", rule: { kind: "quit", statement: "Run", breakDefinition: "No run" } } });
    const secret = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "No porn", isPrivate: true, displayLabel: "Focus", rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it" } } });
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: habit.body.id, entryType: "quit_kept", localDate: "2026-11-19" } });
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: secret.body.id, entryType: "quit_kept", localDate: "2026-11-19" } });
    clock = new Date("2026-11-20T12:00:00Z"); // entries cannot be dated in the future
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: habit.body.id, entryType: "quit_broke", localDate: "2026-11-20" } });
    clock = FIXED_NOW; // Thu 2026-11-26 → the review week is 23–29, the previous one 16–22

    const review = await t.json<ReviewDto>("GET", "/api/review", { token });
    // Run: 19 kept, 20 broke, 21 + 22 not logged → 4 scheduled; the private habit is excluded by default.
    expect(review.body.previousTotals).toEqual({ scheduled: 4, met: 1, metFull: 0, missed: 1, notLogged: 2, pending: 0 });
    expect(JSON.stringify(review.body)).not.toContain("porn");

    const withPrivate = await t.json<ReviewDto>("GET", "/api/review?includePrivate=1", { token });
    expect(withPrivate.body.previousTotals?.scheduled).toBe(8);

    const earlier = await t.json<ReviewDto>("GET", "/api/review?week=2026-11-16", { token });
    expect(earlier.body.previousTotals).toBeNull();
  });
});
