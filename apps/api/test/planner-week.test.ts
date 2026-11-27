// Week overview and due tasks: the connectors between Plan and Today.
import type { BlockDto, PlanDayDto, PlanWeekDto, TaskDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = FIXED_NOW; // Thu 2026-11-26, Berlin, week starts Monday

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("week overview", () => {
  it("returns the seven days of the week around a date with block counts, main commitment and due tasks", async () => {
    const block = await t.json<BlockDto>("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-24", startMinute: 540, durationMin: 30, title: "Tuesday block" } });
    await t.json("PUT", `/api/plan/blocks/${block.body.id}`, { token, body: { status: "done" } });
    await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-24", startMinute: 600, durationMin: 30, title: "Second block" } });
    const task = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Due Friday", dueDate: "2026-11-27" } });
    await t.json("PUT", "/api/plan/2026-11-26/main", { token, body: { taskId: task.body.id } });
    await t.json("PUT", "/api/plan/2026-11-23/main", { token, body: { text: "Monday line" } });
    await t.json("POST", "/api/plan/2026-11-23/main/complete", { token, body: {} });

    const week = await t.json<PlanWeekDto>("GET", "/api/plan/week?date=2026-11-26", { token });
    expect(week.status).toBe(200);
    expect([week.body.from, week.body.to, week.body.today]).toEqual(["2026-11-23", "2026-11-29", "2026-11-26"]);
    expect(week.body.days.map((d) => d.date)).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"]);
    expect(week.body.days[0]).toMatchObject({ main: { title: "Monday line", completed: true }, blocks: { planned: 0, done: 0, skipped: 0 }, due: 0 });
    expect(week.body.days[1]).toMatchObject({ blocks: { planned: 2, done: 1, skipped: 0 }, main: null });
    expect(week.body.days[3]).toMatchObject({ main: { title: "Due Friday", completed: false } });
    expect(week.body.days[4]).toMatchObject({ due: 1 });

    // Any date of the week resolves to the same week; the default is the current week.
    const sameWeek = await t.json<PlanWeekDto>("GET", "/api/plan/week?date=2026-11-29", { token });
    expect(sameWeek.body.from).toBe("2026-11-23");
    expect((await t.json<PlanWeekDto>("GET", "/api/plan/week", { token })).body.from).toBe("2026-11-23");
    expect((await t.call("GET", "/api/plan/week?date=nope", { token })).status).toBe(400);
  });
});

describe("review nudge on Today", () => {
  it("appears only in the first three days of a week, only when last week is unreviewed and there was something to review", async () => {
    // Thursday: outside the window.
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.reviewNudge).toBeNull();
    // Monday of the next week, but no habit existed before this week → nothing to review.
    clock = new Date("2026-11-30T12:00:00Z");
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.reviewNudge).toBeNull();
    // A habit created last Thursday makes last week reviewable.
    clock = FIXED_NOW;
    await t.json("POST", "/api/habits", { token, body: { name: "Nudge me", rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });
    clock = new Date("2026-11-30T12:00:00Z");
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.reviewNudge).toEqual({ weekStart: "2026-11-23" });
    clock = new Date("2026-12-02T12:00:00Z"); // Wednesday: still inside
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.reviewNudge).toEqual({ weekStart: "2026-11-23" });
    clock = new Date("2026-12-03T12:00:00Z"); // Thursday: window closed
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.reviewNudge).toBeNull();
    // Completing the review clears it inside the window.
    clock = new Date("2026-11-30T12:00:00Z");
    await t.json("PUT", "/api/review/2026-11-23", { token, body: { completed: true } });
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.reviewNudge).toBeNull();
    clock = FIXED_NOW;
  });
});

describe("copying a day's blocks", () => {
  it("copies planned/done blocks as planned, drops skipped ones and duplicates, keeps links only when they still make sense", async () => {
    const task = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Open task" } });
    const doneTask = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Finished task" } });
    await t.json("PUT", `/api/tasks/${doneTask.body.id}`, { token, body: { status: "done" } });
    const a = await t.json<BlockDto>("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-20", startMinute: 420, durationMin: 30, title: "Morning pages", taskId: task.body.id, note: "coffee" } });
    await t.json("PUT", `/api/plan/blocks/${a.body.id}`, { token, body: { status: "done" } });
    const b = await t.json<BlockDto>("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-20", startMinute: 600, durationMin: 45, title: "Skipped one" } });
    await t.json("PUT", `/api/plan/blocks/${b.body.id}`, { token, body: { status: "skipped" } });
    await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-20", startMinute: 900, durationMin: 60, title: "Review", taskId: doneTask.body.id } });

    const copied = await t.json<{ created: BlockDto[] }>("POST", "/api/plan/blocks/copy", { token, body: { from: "2026-11-20", to: "2026-11-28" } });
    expect(copied.status).toBe(201);
    expect(copied.body.created.map((x) => [x.title, x.startMinute, x.status, x.taskId, x.note])).toEqual([
      ["Morning pages", 420, "planned", task.body.id, "coffee"],
      ["Review", 900, "planned", null, null],
    ]);
    // Running it again adds nothing; the source day is untouched.
    const again = await t.json<{ created: BlockDto[] }>("POST", "/api/plan/blocks/copy", { token, body: { from: "2026-11-20", to: "2026-11-28" } });
    expect(again.body.created).toEqual([]);
    const target = await t.json<PlanDayDto>("GET", "/api/plan?date=2026-11-28", { token });
    expect(target.body.blocks.map((x) => x.title)).toEqual(["Morning pages", "Review"]);
    const source = await t.json<PlanDayDto>("GET", "/api/plan?date=2026-11-20", { token });
    expect(source.body.blocks.map((x) => x.status)).toEqual(["done", "skipped", "planned"]);
    expect((await t.call("POST", "/api/plan/blocks/copy", { token, body: { from: "2026-11-20", to: "2026-11-20" } })).status).toBe(400);
  });
});

describe("due tasks on Today", () => {
  it("lists open tasks due today or earlier, earliest first, and drops them once done", async () => {
    const overdue = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Overdue", dueDate: "2026-11-20" } });
    const today = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Due today", dueDate: "2026-11-26" } });
    await t.json("POST", "/api/tasks", { token, body: { title: "Due tomorrow", dueDate: "2026-11-27" } });
    await t.json("POST", "/api/tasks", { token, body: { title: "No due date" } });
    const view = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(view.body.dueTasks.map((x) => x.title)).toEqual(["Overdue", "Due today"]);
    await t.json("PUT", `/api/tasks/${overdue.body.id}`, { token, body: { status: "done" } });
    await t.json("PUT", `/api/tasks/${today.body.id}`, { token, body: { status: "dropped" } });
    expect((await t.json<TodayDto>("GET", "/api/today", { token })).body.dueTasks).toEqual([]);
  });
});
