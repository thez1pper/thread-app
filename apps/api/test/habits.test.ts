import type { CheckinResultDto, HabitDetailDto, HabitDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = FIXED_NOW;

const writingRule = {
  kind: "build",
  action: "write",
  cue: "After coffee",
  schedule: { type: "weekdays", days: [1, 3, 4, 5] }, // Mon Wed Thu Fri – today (Thu) is scheduled
  measure: { type: "duration", minimum: 5, target: 20 },
};
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("habits – create and read", () => {
  let habitId: string;

  it("creates a habit with a readable sentence and example, effective today", async () => {
    const res = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Writing", rule: writingRule } });
    expect(res.status).toBe(201);
    habitId = res.body.id;
    expect(res.body.sentence).toBe("After coffee on Monday, Wednesday, Thursday, and Friday, write for 20 minutes. 5 minutes is my minimum.");
    expect(res.body.example).toContain("13 minutes meets the minimum");
    expect(res.body.ruleVersions).toHaveLength(1);
    expect(res.body.ruleVersions[0]).toMatchObject({ version: 1, effectiveFrom: "2026-11-26" });
    expect(res.body.today).toBe("2026-11-26");
    expect(res.body.current).toMatchObject({ state: "pending", start: "2026-11-26" });
  });

  it("validates rules and bodies", async () => {
    expect((await t.call("POST", "/api/habits", { token, body: { name: "", rule: writingRule } })).status).toBe(400);
    expect(
      (await t.call("POST", "/api/habits", { token, body: { name: "x", rule: { ...writingRule, measure: { type: "duration", minimum: 30, target: 20 } } } })).status,
    ).toBe(400);
    expect((await t.call("POST", "/api/habits", { token, body: { name: "x", rule: { kind: "quit" } } })).status).toBe(400);
  });

  it("lists habits with masking for private ones", async () => {
    const priv = await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "No porn", isPrivate: true, displayLabel: "Focus", rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" } },
    });
    expect(priv.status).toBe(201);
    expect(priv.body.name).toBe("No porn"); // detail is unmasked
    const list = await t.json<{ habits: HabitDto[] }>("GET", "/api/habits", { token });
    const masked = list.body.habits.find((h) => h.id === priv.body.id)!;
    expect(masked).toMatchObject({ name: "Focus", masked: true, rule: null, sentence: null });
    const open = list.body.habits.find((h) => h.id === habitId)!;
    expect(open).toMatchObject({ name: "Writing", masked: false });
    expect(open.sentence).toContain("write for 20 minutes");
  });

  it("archives and hides from the default list", async () => {
    const extra = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Temp", rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });
    const upd = await t.json<HabitDto>("PUT", `/api/habits/${extra.body.id}`, { token, body: { archived: true } });
    expect(upd.status).toBe(200);
    expect(upd.body.archivedAt).not.toBeNull();
    const list = await t.json<{ habits: HabitDto[] }>("GET", "/api/habits", { token });
    expect(list.body.habits.some((h) => h.id === extra.body.id)).toBe(false);
    const all = await t.json<{ habits: HabitDto[] }>("GET", "/api/habits?includeArchived=1", { token });
    expect(all.body.habits.some((h) => h.id === extra.body.id)).toBe(true);
    expect((await t.call("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: extra.body.id, entryType: "quit_kept", localDate: "2026-11-26" } })).status).toBe(400);
  });
});

describe("check-ins", () => {
  let habitId: string;

  beforeAll(async () => {
    const res = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Writing 2", rule: writingRule } });
    habitId = res.body.id;
  });

  it("is idempotent for the same client entry id – sequentially and in parallel", async () => {
    const cid = uuid();
    const body = { habitId, entryType: "build_done", localDate: "2026-11-26", value: 12 };
    const first = await t.json<CheckinResultDto>("PUT", `/api/checkins/${cid}`, { token, body });
    expect(first.status).toBe(201);
    expect(first.body.created).toBe(true);
    const retry = await t.json<CheckinResultDto>("PUT", `/api/checkins/${cid}`, { token, body });
    expect(retry.status).toBe(200);
    expect(retry.body.created).toBe(false);
    expect(retry.body.checkin.id).toBe(first.body.checkin.id);

    const parallelId = uuid();
    const results = await Promise.all(Array.from({ length: 5 }, () => t.json<CheckinResultDto>("PUT", `/api/checkins/${parallelId}`, { token, body: { ...body, value: 3 } })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(new Set(results.map((r) => r.body.checkin.id)).size).toBe(1);

    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(detail.body.entries).toHaveLength(2);
    expect(detail.body.current).toMatchObject({ state: "met", progress: { value: 15, minimum: 5, target: 20 } });
    expect(detail.body.streaks).toMatchObject({ participation: 1, full: 0 });
  });

  it("shows up for a second session of the same owner on Today", async () => {
    const laptop = await t.tokenFor("user_a", { sid: "sess_laptop" });
    const today = await t.json<TodayDto>("GET", "/api/today", { token: laptop });
    expect(today.body.date).toBe("2026-11-26");
    const item = today.body.items.find((i) => i.habit.id === habitId)!;
    expect(item.habit.current?.state).toBe("met");
    expect(item.entries).toHaveLength(2);
    expect(item.entries.every((e) => e.isLate === false)).toBe(true);
  });

  it("rejects wrong entry types, future dates, dates before the habit started and missing values", async () => {
    const put = (body: Record<string, unknown>) => t.call("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, ...body } });
    expect((await put({ entryType: "quit_kept", localDate: "2026-11-26" })).status).toBe(400);
    expect((await put({ entryType: "build_done", localDate: "2026-11-27", value: 5 })).status).toBe(400);
    expect((await put({ entryType: "build_done", localDate: "2026-11-20", value: 5 })).status).toBe(400);
    expect((await put({ entryType: "build_done", localDate: "2026-11-26" })).status).toBe(400);
    expect((await put({ entryType: "build_done", localDate: "2026-11-26", value: -1 })).status).toBe(400);
    expect((await put({ entryType: "build_done", localDate: "not-a-date", value: 1 })).status).toBe(400);
  });

  it("corrects an entry, keeps the previous values as a revision and recomputes the state", async () => {
    const cid = uuid();
    const created = await t.json<CheckinResultDto>("PUT", `/api/checkins/${cid}`, { token, body: { habitId, entryType: "build_done", localDate: "2026-11-26", value: 2 } });
    const corrected = await t.json<CheckinResultDto>("POST", `/api/checkins/${created.body.checkin.id}/correction`, { token, body: { value: 10, reason: "typo" } });
    expect(corrected.status).toBe(200);
    expect(corrected.body.checkin).toMatchObject({ value: 10, editedAt: expect.any(String) });
    expect(corrected.body.checkin.revisions).toEqual([expect.objectContaining({ value: 2, reason: "typo" })]);
    expect(corrected.body.habit.current?.progress).toMatchObject({ value: 25 });
    expect(corrected.body.habit.current?.state).toBe("met_full");
    expect((await t.call("POST", `/api/checkins/${created.body.checkin.id}/correction`, { token, body: {} })).status).toBe(400);
  });

  it("soft-deletes an entry with a revision and keeps deleting idempotent", async () => {
    const cid = uuid();
    const created = await t.json<CheckinResultDto>("PUT", `/api/checkins/${cid}`, { token, body: { habitId, entryType: "build_done", localDate: "2026-11-26", value: 1 } });
    const before = created.body.habit.current?.progress as { value: number };
    const del = await t.json<CheckinResultDto>("DELETE", `/api/checkins/${created.body.checkin.id}`, { token });
    expect(del.status).toBe(200);
    expect(del.body.checkin.deletedAt).not.toBeNull();
    expect((del.body.habit.current?.progress as { value: number }).value).toBe(before.value - 1);
    const again = await t.json<CheckinResultDto>("DELETE", `/api/checkins/${created.body.checkin.id}`, { token });
    expect(again.status).toBe(200);
    expect(again.body.checkin.revisions).toHaveLength(1);
    expect((await t.call("POST", `/api/checkins/${created.body.checkin.id}/correction`, { token, body: { value: 3 } })).status).toBe(404);
  });
});

describe("rule versions apply prospectively", () => {
  it("keeps yesterday's evaluation when the target changes today", async () => {
    // Move the clock: create the habit "yesterday", log 25 minutes, then change the rule "today".
    clock = new Date("2026-11-25T12:00:00Z");
    const created = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Writing 3", rule: { ...writingRule, schedule: { type: "daily" } } } });
    const habitId = created.body.id;
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, entryType: "build_done", localDate: "2026-11-25", value: 25 } });
    clock = FIXED_NOW;

    const past = await t.call("POST", `/api/habits/${habitId}/rules`, { token, body: { rule: { ...writingRule, schedule: { type: "daily" } }, effectiveFrom: "2026-11-25" } });
    expect(past.status).toBe(400);
    const wrongKind = await t.call("POST", `/api/habits/${habitId}/rules`, { token, body: { rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });
    expect(wrongKind.status).toBe(400);

    const v2 = await t.json<{ ruleVersion: { version: number; effectiveFrom: string } }>("POST", `/api/habits/${habitId}/rules`, {
      token,
      body: { rule: { ...writingRule, schedule: { type: "daily" }, measure: { type: "duration", minimum: 5, target: 30 } } },
    });
    expect(v2.status).toBe(201);
    expect(v2.body.ruleVersion).toMatchObject({ version: 2, effectiveFrom: "2026-11-26" });

    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, entryType: "build_done", localDate: "2026-11-26", value: 25 } });
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    const yesterday = detail.body.periods.find((p) => p.start === "2026-11-25")!;
    const today = detail.body.periods.find((p) => p.start === "2026-11-26")!;
    expect([yesterday.ruleVersion, yesterday.state]).toEqual([1, "met_full"]);
    expect([today.ruleVersion, today.state]).toEqual([2, "met"]);
    expect(detail.body.ruleVersions.map((v) => v.version)).toEqual([1, 2]);
  });

  it("flags entries recorded after their period closed as late", async () => {
    const created = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Quit late", rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });
    const habitId = created.body.id;
    // Recorded today for a day that the habit did not exist yet → 400; so use a habit created earlier via clock.
    clock = new Date("2026-11-24T12:00:00Z");
    const earlier = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Quit earlier", rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });
    clock = FIXED_NOW;
    const late = await t.json<CheckinResultDto>("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: earlier.body.id, entryType: "quit_kept", localDate: "2026-11-24" } });
    expect(late.body.checkin.isLate).toBe(true);
    const onTime = await t.json<CheckinResultDto>("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, entryType: "quit_kept", localDate: "2026-11-26" } });
    expect(onTime.body.checkin.isLate).toBe(false);
    // The late entry verifies the 24th, but the 25th stays unlogged: no current streak, best of 1.
    expect(late.body.habit.streaks).toMatchObject({ participation: 0, bestParticipation: 1 });
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${earlier.body.id}`, { token });
    expect(detail.body.periods.map((p) => [p.start, p.state, p.hasLateEntries])).toEqual([
      ["2026-11-24", "met", true],
      ["2026-11-25", "not_logged", false],
      ["2026-11-26", "pending", false],
    ]);
  });
});

describe("reduce and quit flows through the API", () => {
  it("reduce: events, confirmation and overshoot", async () => {
    clock = new Date("2026-11-24T12:00:00Z");
    const habit = await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "Scrolling", rule: { kind: "reduce", behavior: "scrolling", limit: { measure: "duration", max: 30 }, period: "day" } },
    });
    const id = habit.body.id;
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: id, entryType: "reduce_event", localDate: "2026-11-24", value: 10 } });
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: id, entryType: "reduce_close", localDate: "2026-11-24", value: 25 } });
    clock = new Date("2026-11-25T12:00:00Z");
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: id, entryType: "reduce_event", localDate: "2026-11-25", value: 35 } });
    clock = FIXED_NOW;
    const missingValue = await t.call("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: id, entryType: "reduce_event", localDate: "2026-11-26" } });
    expect(missingValue.status).toBe(400);
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${id}`, { token });
    expect(detail.body.periods.map((p) => [p.start, p.state])).toEqual([
      ["2026-11-24", "met"],
      ["2026-11-25", "missed"],
      ["2026-11-26", "pending"],
    ]);
    expect(detail.body.allCounts).toMatchObject({ scheduled: 3, met: 1, missed: 1, pending: 1, notLogged: 0 });
  });

  it("quit: kept, broke with a next action, and an unlogged day", async () => {
    clock = new Date("2026-11-22T12:00:00Z");
    const habit = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Focus 2", rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" } } });
    const id = habit.body.id;
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: id, entryType: "quit_kept", localDate: "2026-11-22" } });
    clock = new Date("2026-11-23T12:00:00Z");
    const broke = await t.json<CheckinResultDto>("PUT", `/api/checkins/${uuid()}`, {
      token,
      body: { habitId: id, entryType: "quit_broke", localDate: "2026-11-23", note: "late, phone in bed", nextAction: "phone charges in the kitchen" },
    });
    expect(broke.body.checkin).toMatchObject({ value: null, nextAction: "phone charges in the kitchen" });
    clock = FIXED_NOW;
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: id, entryType: "quit_kept", localDate: "2026-11-25" } });
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${id}`, { token });
    expect(detail.body.periods.map((p) => [p.start, p.state])).toEqual([
      ["2026-11-22", "met"],
      ["2026-11-23", "missed"],
      ["2026-11-24", "not_logged"],
      ["2026-11-25", "met"],
      ["2026-11-26", "pending"],
    ]);
    expect(detail.body.streaks).toMatchObject({ participation: 1, bestParticipation: 1 });
  });
});
