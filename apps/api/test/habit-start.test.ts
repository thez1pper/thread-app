// A rule may start later than today – never earlier. Until then nothing is scheduled and nothing can be logged.
import type { HabitDetailDto, HabitDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = FIXED_NOW; // Thu 2026-11-26
const uuid = () => crypto.randomUUID();
const rule = { kind: "quit", statement: "No sugar after dinner", breakDefinition: "Any dessert" };

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("habits starting later", () => {
  it("accepts tomorrow, refuses the past and far futures, and schedules nothing before the start", async () => {
    const created = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Dessert rule", rule, effectiveFrom: "2026-11-30" } });
    expect(created.status).toBe(201);
    expect(created.body.ruleEffectiveFrom).toBe("2026-11-30");
    expect(created.body.current).toBeNull();
    expect(created.body.periods).toEqual([]);
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.items.some((i) => i.habit.id === created.body.id)).toBe(false);
    const list = await t.json<{ habits: HabitDto[] }>("GET", "/api/habits", { token });
    expect(list.body.habits.find((h) => h.id === created.body.id)?.ruleEffectiveFrom).toBe("2026-11-30");

    const early = await t.json<{ message: string }>("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: created.body.id, entryType: "quit_kept", localDate: "2026-11-26" } });
    expect([early.status, early.body.message]).toEqual([400, "This habit starts on 2026-11-30"]);

    expect((await t.call("POST", "/api/habits", { token, body: { name: "x", rule, effectiveFrom: "2026-11-25" } })).status).toBe(400);
    expect((await t.call("POST", "/api/habits", { token, body: { name: "x", rule, effectiveFrom: "2027-02-01" } })).status).toBe(400);

    // On the start day it is simply scheduled, with a clean record behind it.
    clock = new Date("2026-11-30T12:00:00Z");
    const onStart = await t.json<HabitDetailDto>("GET", `/api/habits/${created.body.id}`, { token });
    expect(onStart.body.current?.start).toBe("2026-11-30");
    expect(onStart.body.allCounts).toMatchObject({ scheduled: 1, notLogged: 0, pending: 1 });
    clock = FIXED_NOW;
  });
});
