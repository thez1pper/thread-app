// Phase 5: weekly review with named denominators, private masking, planner summary, habit stats.
import type { HabitDetailDto, HabitStatsDto, ReviewDto, ReviewRecordDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = FIXED_NOW; // Thu 2026-11-26
const uuid = () => crypto.randomUUID();
const at = (iso: string) => {
  clock = new Date(iso);
};

async function checkin(habitId: string, entryType: string, localDate: string, value: number | null = null) {
  const res = await t.call("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId, entryType, localDate, value } });
  if (res.status >= 300) throw new Error(`checkin failed ${res.status}: ${await res.text()}`);
}

let writing: string;
let scrolling: string;
let focus: string;

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
  // Habits created on Mon 2026-11-16 so last week (16–22) is fully covered.
  at("2026-11-16T08:00:00Z");
  writing = (
    await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "Writing", rule: { kind: "build", action: "write", schedule: { type: "weekdays", days: [1, 3, 5] }, measure: { type: "duration", minimum: 5, target: 20 } } },
    })
  ).body.id;
  scrolling = (
    await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "Scrolling", rule: { kind: "reduce", behavior: "scrolling", limit: { measure: "duration", max: 30 }, period: "day" } },
    })
  ).body.id;
  focus = (
    await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "No porn", isPrivate: true, displayLabel: "Focus", rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" } },
    })
  ).body.id;
  // Week 16–22: Writing Mon 20 (full), Wed 12 (met), Fri not logged. Scrolling: 4 under limit, 2 over, 1 not closed.
  await checkin(writing, "build_done", "2026-11-16", 20);
  at("2026-11-18T08:00:00Z");
  await checkin(writing, "build_done", "2026-11-18", 12);
  for (const [d, v] of [
    ["2026-11-16", 10],
    ["2026-11-17", 20],
    ["2026-11-18", 48],
    ["2026-11-19", 5],
    ["2026-11-21", 61],
    ["2026-11-22", 15],
  ] as const) {
    at(`${d}T20:00:00Z`);
    await checkin(scrolling, "reduce_event", d, v);
    if (v <= 30) await checkin(scrolling, "reduce_close", d, v);
  }
  // 2026-11-20: no scrolling entries → not logged. Focus: kept all week except broke on 19th (late evening).
  for (const d of ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-20", "2026-11-21", "2026-11-22"]) {
    at(`${d}T21:00:00Z`);
    await checkin(focus, "quit_kept", d);
  }
  at("2026-11-19T22:30:00Z");
  await checkin(focus, "quit_broke", "2026-11-19");
  // Planner activity in that week.
  await t.json("PUT", "/api/plan/2026-11-19/main", { token, body: { text: "Chapter 3" } });
  await t.json("POST", "/api/plan/2026-11-19/main/complete", { token, body: {} });
  await t.json("PUT", "/api/plan/2026-11-20/main", { token, body: { text: "Outline" } });
  await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-19", startMinute: 540, durationMin: 60, title: "Writing", habitId: writing } });
  const block2 = await t.json<{ id: string }>("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-20", startMinute: 540, durationMin: 60, title: "Writing" } });
  await t.json("PUT", `/api/plan/blocks/${block2.body.id}`, { token, body: { status: "done" } });
  const task = await t.json<{ id: string }>("POST", "/api/tasks", { token, body: { title: "Buy a mat" } });
  await t.json("PUT", `/api/tasks/${task.body.id}`, { token, body: { status: "done" } });
  clock = FIXED_NOW;
});
afterAll(async () => {
  await t.close();
});

describe("weekly review", () => {
  it("reports met / missed / not logged with denominators and hides private habits by default", async () => {
    const res = await t.json<ReviewDto>("GET", "/api/review?week=2026-11-18", { token });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ weekStart: "2026-11-16", weekEnd: "2026-11-22", closed: true, privateHidden: 1 });
    const w = res.body.habits.find((h) => h.habit.id === writing)!;
    expect(w.counts).toMatchObject({ scheduled: 3, met: 2, metFull: 1, missed: 0, notLogged: 1 });
    expect(w.sentence).toBe("2 of 3 scheduled days met · 1 at full target · 1 not logged");
    const s = res.body.habits.find((h) => h.habit.id === scrolling)!;
    expect(s.counts).toMatchObject({ scheduled: 7, met: 4, missed: 2, notLogged: 1 });
    expect(s.sentence).toBe("4 of 7 scheduled days met · 2 missed · 1 not logged");
    expect(res.body.habits.some((h) => h.habit.id === focus)).toBe(false);
    expect(res.body.totals).toMatchObject({ scheduled: 10, met: 6, missed: 2, notLogged: 2 });
    expect(res.body.totalsSentence).toBe("6 of 10 scheduled periods met · 1 at full target · 2 missed · 2 not logged");
    expect(JSON.stringify(res.body)).not.toContain("No porn");
    expect(res.body.tasks).toMatchObject({ done: 1 });
    expect(res.body.blocks).toMatchObject({ planned: 2, done: 1, skipped: 0 });
    expect(res.body.mainCommitments).toEqual({ set: 2, completed: 1 });
  });

  it("includes private habits only on request (masked) or when the owner reveals names", async () => {
    const inc = await t.json<ReviewDto>("GET", "/api/review?week=2026-11-18&includePrivate=1", { token });
    const f = inc.body.habits.find((h) => h.habit.id === focus)!;
    expect(f.habit.name).toBe("Focus");
    expect(f.counts).toMatchObject({ scheduled: 7, met: 6, missed: 1, notLogged: 0 });
    expect(inc.body.privateHidden).toBe(0);
    expect(inc.body.totals.scheduled).toBe(17);
    expect(inc.body.urges).toBe(0);
    await t.json("PUT", "/api/settings", { token, body: { showPrivateNames: true } });
    const revealed = await t.json<ReviewDto>("GET", "/api/review?week=2026-11-18", { token });
    expect(revealed.body.habits.find((h) => h.habit.id === focus)?.habit.name).toBe("No porn");
    await t.json("PUT", "/api/settings", { token, body: { showPrivateNames: false } });
  });

  it("the current week is open and a future week is rejected; a rule change today leaves last week untouched", async () => {
    const current = await t.json<ReviewDto>("GET", "/api/review", { token });
    expect(current.body).toMatchObject({ weekStart: "2026-11-23", closed: false });
    expect(current.body.totals.pending).toBeGreaterThan(0);
    expect((await t.call("GET", "/api/review?week=2026-12-10", { token })).status).toBe(400);
    expect((await t.call("GET", "/api/review?week=nope", { token })).status).toBe(400);
    await t.json("POST", `/api/habits/${writing}/rules`, {
      token,
      body: { rule: { kind: "build", action: "write", schedule: { type: "weekdays", days: [1, 3, 5] }, measure: { type: "duration", minimum: 5, target: 60 } } },
    });
    const last = await t.json<ReviewDto>("GET", "/api/review?week=2026-11-18", { token });
    expect(last.body.habits.find((h) => h.habit.id === writing)!.counts).toMatchObject({ met: 2, metFull: 1 });
  });

  it("saves the obstacle and one change, normalises the week, and shows last week's change next week", async () => {
    const saved = await t.json<ReviewRecordDto>("PUT", "/api/review/2026-11-18", {
      token,
      body: { obstacle: "Too tired to write in the evening – Friday dropped entirely.", change: "Move the writing block to 7:30", changeKind: "block" },
    });
    expect(saved.status).toBe(200);
    expect(saved.body.weekStart).toBe("2026-11-16");
    const again = await t.json<ReviewRecordDto>("PUT", "/api/review/2026-11-16", { token, body: { completed: true } });
    expect(again.body.completedAt).not.toBeNull();
    expect(again.body.change).toBe("Move the writing block to 7:30");
    const next = await t.json<ReviewDto>("GET", "/api/review?week=2026-11-25", { token });
    expect(next.body.previous?.change).toBe("Move the writing block to 7:30");
    expect(next.body.review).toBeNull();
    expect((await t.call("PUT", "/api/review/2026-11-16", { token, body: {} })).status).toBe(400);
  });
});

describe("habit stats", () => {
  it("returns weekly series, weekday pattern and risk hours", async () => {
    const s = await t.json<HabitStatsDto>("GET", `/api/habits/${focus}/stats?weeks=4`, { token });
    expect(s.status).toBe(200);
    expect(s.body.weeks).toHaveLength(4);
    expect(s.body.weeks[2]).toMatchObject({ weekStart: "2026-11-16", scheduled: 7, met: 6, missed: 1 });
    expect(s.body.riskHours.reduce((a, b) => a + b, 0)).toBe(1);
    expect(s.body.riskHours[23]).toBe(1); // 22:30Z = 23:30 CET
    expect(s.body.riskWindow).toMatchObject({ count: 1 });
    const w = await t.json<HabitStatsDto>("GET", `/api/habits/${writing}/stats`, { token });
    expect(w.body.weeks).toHaveLength(12);
    expect(w.body.weekdays.filter((d) => d.scheduled > 0).map((d) => d.weekday)).toEqual(expect.arrayContaining([1, 3, 5]));
    expect((await t.call("GET", `/api/habits/${uuid()}/stats`, { token })).status).toBe(404);
    expect((await t.call("GET", `/api/habits/${writing}/stats?weeks=99`, { token })).status).toBe(200);
  });
});
