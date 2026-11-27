// A planning day that starts at 04:00: late nights belong to the day before, for habits, check-ins and Today.
import type { CheckinResultDto, HabitDetailDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = FIXED_NOW; // Thu 2026-11-26 13:00 Berlin
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("day start after midnight", () => {
  it("validates the setting and moves the planning day for habits, check-ins and Today", async () => {
    expect((await t.call("PUT", "/api/settings", { token, body: { dayStartMinute: 360 } })).status).toBe(400);
    expect((await t.call("PUT", "/api/settings", { token, body: { dayStartMinute: -1 } })).status).toBe(400);
    const set = await t.json<{ dayStartMinute: number }>("PUT", "/api/settings", { token, body: { dayStartMinute: 240 } });
    expect(set.body.dayStartMinute).toBe(240);

    const habit = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "No late snacks", rule: { kind: "quit", statement: "No snacks after dinner", breakDefinition: "Any snack" } } });
    expect(habit.body.today).toBe("2026-11-26");

    // 01:30 on the calendar night of Nov 27→28 is still planning day Nov 27 (minute 25:30).
    clock = new Date("2026-11-28T00:30:00Z");
    const night = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(night.body.date).toBe("2026-11-27");
    expect(night.body.nowMinute).toBe(25 * 60 + 30);
    const kept = await t.json<CheckinResultDto>("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: habit.body.id, entryType: "quit_kept", localDate: "2026-11-27" } });
    expect([kept.status, kept.body.checkin.isLate, kept.body.habit.current?.start]).toEqual([201, false, "2026-11-27"]);
    // Nov 28 is still the future at that moment.
    expect((await t.call("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: habit.body.id, entryType: "quit_kept", localDate: "2026-11-28" } })).status).toBe(400);

    // 04:30 on Nov 28: the day has turned; an entry for Nov 27 is now a late entry.
    clock = new Date("2026-11-28T03:30:00Z");
    const morning = await t.json<TodayDto>("GET", "/api/today", { token });
    expect([morning.body.date, morning.body.nowMinute]).toEqual(["2026-11-28", 4 * 60 + 30]);
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${habit.body.id}`, { token });
    expect(detail.body.periods.map((p) => [p.start, p.state])).toEqual([
      ["2026-11-26", "not_logged"],
      ["2026-11-27", "met"],
      ["2026-11-28", "pending"],
    ]);
    const late = await t.json<CheckinResultDto>("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: habit.body.id, entryType: "quit_kept", localDate: "2026-11-26" } });
    expect(late.body.checkin.isLate).toBe(true);

    // Back to midnight: the same instant is plainly Nov 28 again.
    await t.json("PUT", "/api/settings", { token, body: { dayStartMinute: 0 } });
    clock = new Date("2026-11-28T00:30:00Z");
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.date).toBe("2026-11-28");
    clock = FIXED_NOW;
  });
});
