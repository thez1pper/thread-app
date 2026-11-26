// Pauses: a labelled gap in the schedule that neither breaks nor extends a streak.
import type { HabitDetailDto, PauseDto, ReviewDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = new Date("2026-11-20T12:00:00Z"); // habit created on Fri 2026-11-20
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("pauses", () => {
  let habitId: string;

  it("removes paused days from the record without touching check-ins; today's pause hides the habit from Today", async () => {
    const created = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Run", rule: { kind: "quit", statement: "No skipping", breakDefinition: "A day without a run" } } });
    habitId = created.body.id;
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, entryType: "quit_kept", localDate: "2026-11-20" } });
    clock = FIXED_NOW; // Thu 2026-11-26
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, entryType: "quit_kept", localDate: "2026-11-21" } });

    const before = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(before.body.periods.map((p) => p.state)).toEqual(["met", "met", "not_logged", "not_logged", "not_logged", "not_logged", "pending"]);
    expect(before.body.pauses).toEqual([]);

    // Sick from Sunday to Wednesday.
    const pause = await t.json<PauseDto>("POST", `/api/habits/${habitId}/pauses`, { token, body: { from: "2026-11-22", to: "2026-11-25", reason: "flu" } });
    expect(pause.status).toBe(201);
    expect(pause.body).toMatchObject({ habitId, from: "2026-11-22", to: "2026-11-25", reason: "flu" });

    const after = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(after.body.periods.map((p) => [p.start, p.state])).toEqual([
      ["2026-11-20", "met"],
      ["2026-11-21", "met"],
      ["2026-11-26", "pending"],
    ]);
    expect(after.body.streaks.participation).toBe(2);
    expect(after.body.pausedUntil).toBeNull();
    expect(after.body.pauses.map((p) => p.id)).toEqual([pause.body.id]);
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.items.some((i) => i.habit.id === habitId)).toBe(true);

    // Extend the pause over today: nothing is asked for today, and a check-in for a paused day is refused.
    const extended = await t.json<PauseDto>("PUT", `/api/pauses/${pause.body.id}`, { token, body: { to: "2026-11-27" } });
    expect(extended.body.to).toBe("2026-11-27");
    const paused = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(paused.body.current).toBeNull();
    expect(paused.body.pausedUntil).toBe("2026-11-27");
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.items.some((i) => i.habit.id === habitId)).toBe(false);
    const refused = await t.json<{ message: string }>("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, entryType: "quit_kept", localDate: "2026-11-26" } });
    expect([refused.status, refused.body.message]).toEqual([400, "This day is paused for this habit"]);

    // Overlaps are refused; ending before the start is refused.
    expect((await t.call("POST", `/api/habits/${habitId}/pauses`, { token, body: { from: "2026-11-27", to: "2026-11-30" } })).status).toBe(409);
    expect((await t.call("PUT", `/api/pauses/${pause.body.id}`, { token, body: { to: "2026-11-21" } })).status).toBe(400);
    expect((await t.call("POST", `/api/habits/${habitId}/pauses`, { token, body: { from: "2026-12-02", to: "2026-12-01" } })).status).toBe(400);

    // The review names the paused days of the week.
    const review = await t.json<ReviewDto>("GET", "/api/review?week=2026-11-23", { token });
    // Mon–Thu paused (future paused days are not counted yet); nothing scheduled so far, but the habit is still listed.
    expect(review.body.habits.find((h) => h.habit.id === habitId)).toMatchObject({ pausedDays: 4, periods: [], sentence: "Paused 4 days – nothing scheduled so far this week" });
  });

  it("round-trips through export and import, and ending a pause brings the habit back", async () => {
    const exp = await t.json<{ habitPauses: Array<{ id: string; habitId: string; from: string; to: string }> }>("GET", "/api/export", { token });
    expect(exp.body.habitPauses).toHaveLength(1);
    const copy = { ...exp.body.habitPauses[0]!, id: uuid(), from: "2026-12-10", to: "2026-12-12" };
    const imported = await t.json<{ problems: string[] }>("POST", "/api/import", { token, body: { mode: "merge", document: { schemaVersion: 2, habitPauses: [copy] } } });
    expect([imported.status, imported.body.problems]).toEqual([201, []]);
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(detail.body.pauses.map((p) => p.from)).toEqual(["2026-11-22", "2026-12-10"]);
    // A dry run reports problems instead of failing; a real import with the same document is rejected.
    const badDoc = { schemaVersion: 2, habitPauses: [{ ...copy, id: uuid(), habitId: uuid() }] };
    const dry = await t.json<{ problems: string[] }>("POST", "/api/import", { token, body: { mode: "merge", dryRun: true, document: badDoc } });
    expect([dry.status, dry.body.problems.length]).toEqual([200, 1]);
    expect(dry.body.problems[0]).toContain("unknown habitId");
    const bad = await t.json<{ message: string }>("POST", "/api/import", { token, body: { mode: "merge", document: badDoc } });
    expect([bad.status, bad.body.message.includes("unknown habitId")]).toEqual([400, true]);

    const first = detail.body.pauses[0]!;
    const removed = await t.json<{ pause: PauseDto }>("DELETE", `/api/pauses/${first.id}`, { token });
    expect(removed.body.pause.id).toBe(first.id);
    const back = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(back.body.current?.start).toBe("2026-11-26");
    expect(back.body.allCounts.notLogged).toBe(4);
    expect((await t.call("DELETE", `/api/pauses/${first.id}`, { token })).status).toBe(404);
  });

  it("refuses pauses on archived habits and on other owners' habits", async () => {
    const other = await t.tokenFor("user_b");
    expect((await t.call("POST", `/api/habits/${habitId}/pauses`, { token: other, body: { from: "2026-11-26", to: "2026-11-27" } })).status).toBe(404);
    await t.json("PUT", `/api/habits/${habitId}`, { token, body: { archived: true } });
    expect((await t.call("POST", `/api/habits/${habitId}/pauses`, { token, body: { from: "2026-11-26", to: "2026-11-27" } })).status).toBe(400);
  });
});
