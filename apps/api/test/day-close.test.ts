// Rituals (Phase B): "Close the day" and the morning pass's hard-habit flag are statements about the day –
// they never log a check-in, finish a block or complete a task.
import type { DayPlanDto, HabitDetailDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, RANDOM_ID, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let other: string;
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => FIXED_NOW });
  token = await t.tokenFor("user_a");
  other = await t.tokenFor("user_b");
});
afterAll(async () => {
  await t.close();
});

describe("Close the day and the hard habit", () => {
  it("flags one habit as hard today, rejects unknown habits, and clears the flag", async () => {
    const walk = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Walk", rule: { kind: "build", action: "walk", schedule: { type: "daily" }, measure: { type: "boolean" } } } });
    const set = await t.json<DayPlanDto>("PUT", "/api/plan/2026-11-26/hard-habit", { token, body: { habitId: walk.body.id } });
    expect(set.status).toBe(200);
    expect(set.body.hardHabitId).toBe(walk.body.id);
    expect(set.body.closedAt).toBeNull();

    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(today.body.hardHabitId).toBe(walk.body.id);
    expect(today.body.dayClosedAt).toBeNull();
    // Flagging is not a check-in.
    expect(today.body.items.find((i) => i.habit.id === walk.body.id)?.habit.current?.state).toBe("pending");

    const unknown = await t.json("PUT", "/api/plan/2026-11-26/hard-habit", { token, body: { habitId: RANDOM_ID } });
    expect(unknown.status).toBe(400);

    const cleared = await t.json<DayPlanDto>("PUT", "/api/plan/2026-11-26/hard-habit", { token, body: { habitId: null } });
    expect(cleared.body.hardHabitId).toBeNull();
  });

  it("closes and reopens the day without touching habits, tasks or blocks", async () => {
    const task = await t.json<{ id: string; status: string }>("POST", "/api/tasks", { token, body: { title: "Call the dentist", dueDate: "2026-11-26" } });
    await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 600, durationMin: 30, title: "Inbox" } });

    const closed = await t.json<DayPlanDto>("POST", "/api/plan/2026-11-26/close", { token });
    expect(closed.status).toBe(200);
    expect(closed.body.closedAt).toBe(FIXED_NOW.toISOString());
    // Closing twice keeps the first timestamp.
    const again = await t.json<DayPlanDto>("POST", "/api/plan/2026-11-26/close", { token });
    expect(again.body.closedAt).toBe(closed.body.closedAt);

    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(today.body.dayClosedAt).toBe(closed.body.closedAt);
    expect(today.body.dueTasks.map((x) => x.id)).toContain(task.body.id);
    expect(today.body.blocksLeft).toBe(1);
    for (const item of today.body.items) expect(item.habit.current?.state).toBe("pending");

    const reopened = await t.json<DayPlanDto>("POST", "/api/plan/2026-11-26/reopen", { token });
    expect(reopened.body.closedAt).toBeNull();
    const after = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(after.body.dayClosedAt).toBeNull();
  });

  it("keeps the fields per owner and carries them through export and import", async () => {
    const mine = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Read", rule: { kind: "quit", statement: "Read", breakDefinition: "No pages" } } });
    await t.json("PUT", "/api/plan/2026-11-26/hard-habit", { token, body: { habitId: mine.body.id } });
    await t.json("POST", "/api/plan/2026-11-26/close", { token });

    const theirs = await t.json<TodayDto>("GET", "/api/today", { token: other });
    expect(theirs.body.hardHabitId).toBeNull();
    expect(theirs.body.dayClosedAt).toBeNull();
    // Another owner cannot flag my habit.
    const cross = await t.json("PUT", "/api/plan/2026-11-26/hard-habit", { token: other, body: { habitId: mine.body.id } });
    expect(cross.status).toBe(400);

    const exported = await t.json<{ dayPlans: Array<{ localDate: string; closedAt: string | null; hardHabitId: string | null }> }>("GET", "/api/export", { token });
    const day = exported.body.dayPlans.find((d) => d.localDate === "2026-11-26");
    expect(day?.closedAt).toBe(FIXED_NOW.toISOString());
    expect(day?.hardHabitId).toBe(mine.body.id);

    // Reopen, then restore the backup: the closed state comes back with it.
    await t.json("POST", "/api/plan/2026-11-26/reopen", { token });
    const imported = await t.json<{ problems: string[] }>("POST", "/api/import", { token, body: { document: exported.body, mode: "merge", dryRun: false } });
    expect(imported.status).toBe(201);
    const restored = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(restored.body.dayClosedAt).toBe(FIXED_NOW.toISOString());
    expect(restored.body.hardHabitId).toBe(mine.body.id);

    // A backup pointing at a habit that does not exist is refused before anything is written.
    const broken = { ...exported.body, dayPlans: [{ ...day!, hardHabitId: uuid() }] };
    const dry = await t.json<{ problems: string[] }>("POST", "/api/import", { token, body: { document: broken, mode: "merge", dryRun: true } });
    expect(dry.body.problems.join(" ")).toMatch(/unknown hardHabitId/);
  });
});
