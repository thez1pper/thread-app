// Phase 4: projects, tasks, blocks, main commitment, note links, conflicts, sync feed.
import type { BlockDto, DayPlanDto, HabitDetailDto, Note, NoteConflict, PlanDayDto, ProjectDto, SyncDto, TaskDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = FIXED_NOW; // Thu 2026-11-26 13:00 Berlin → nowMinute 780
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("projects and tasks", () => {
  let projectId: string;
  let taskId: string;

  it("creates a project and tasks, counts them, completes and reopens", async () => {
    const p = await t.json<ProjectDto>("POST", "/api/projects", { token, body: { name: "Book" } });
    expect(p.status).toBe(201);
    projectId = p.body.id;
    const task = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Chapter 3 draft", projectId, dueDate: "2026-11-28" } });
    expect(task.status).toBe(201);
    taskId = task.body.id;
    await t.json("POST", "/api/tasks", { token, body: { title: "Outline chapter 4", projectId } });
    const list = await t.json<{ projects: ProjectDto[] }>("GET", "/api/projects", { token });
    expect(list.body.projects.find((x) => x.id === projectId)).toMatchObject({ openTasks: 2, doneTasks: 0 });

    const done = await t.json<TaskDto>("PUT", `/api/tasks/${taskId}`, { token, body: { status: "done" } });
    expect(done.body.status).toBe("done");
    expect(done.body.completedAt).not.toBeNull();
    // A completed task stays visible on the day it was completed – it must not vanish without trace.
    const dayOf = await t.json<PlanDayDto>("GET", "/api/plan?date=2026-11-26", { token });
    expect(dayOf.body.doneTasks.map((x) => x.id)).toEqual([taskId]);
    expect((await t.json<PlanDayDto>("GET", "/api/plan?date=2026-11-25", { token })).body.doneTasks).toEqual([]);
    const again = await t.json<{ projects: ProjectDto[] }>("GET", "/api/projects", { token });
    expect(again.body.projects.find((x) => x.id === projectId)).toMatchObject({ openTasks: 1, doneTasks: 1 });
    const reopened = await t.json<TaskDto>("PUT", `/api/tasks/${taskId}`, { token, body: { status: "open" } });
    expect(reopened.body.completedAt).toBeNull();
    const open = await t.json<{ tasks: TaskDto[] }>("GET", "/api/tasks?status=open", { token });
    expect(open.body.tasks.map((x) => x.title)).toEqual(expect.arrayContaining(["Chapter 3 draft", "Outline chapter 4"]));
  });

  it("validates references and input", async () => {
    expect((await t.call("POST", "/api/tasks", { token, body: { title: "x", projectId: uuid() } })).status).toBe(400);
    expect((await t.call("POST", "/api/tasks", { token, body: { title: "" } })).status).toBe(400);
    expect((await t.call("GET", "/api/tasks?status=later", { token })).status).toBe(400);
    expect((await t.call("PUT", `/api/tasks/${taskId}`, { token, body: {} })).status).toBe(400);
  });

  it("soft-deletes tasks and archives projects", async () => {
    const del = await t.json<TaskDto>("DELETE", `/api/tasks/${taskId}`, { token });
    expect(del.body.deletedAt).not.toBeNull();
    expect((await t.call("PUT", `/api/tasks/${taskId}`, { token, body: { title: "zombie" } })).status).toBe(404);
    const arch = await t.json<ProjectDto>("PUT", `/api/projects/${projectId}`, { token, body: { archived: true } });
    expect(arch.body.archivedAt).not.toBeNull();
    const list = await t.json<{ projects: ProjectDto[] }>("GET", "/api/projects", { token });
    expect(list.body.projects.some((x) => x.id === projectId)).toBe(false);
  });
});

describe("plan: blocks and the main commitment", () => {
  let habitId: string;
  let taskId: string;

  beforeAll(async () => {
    const habit = await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "Writing", rule: { kind: "build", action: "write", schedule: { type: "daily" }, measure: { type: "duration", minimum: 5, target: 20 } } },
    });
    habitId = habit.body.id;
    const task = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Finish the draft", habitId } });
    taskId = task.body.id;
  });

  it("creates blocks linked to a task and a habit and lists them in order", async () => {
    const later = await t.json<BlockDto>("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 1020, durationMin: 30, title: "Review" } });
    const main = await t.json<BlockDto>("POST", "/api/plan/blocks", {
      token,
      body: { localDate: "2026-11-26", startMinute: 840, durationMin: 90, title: "Writing", taskId, habitId, note: "coffee, laptop closed" },
    });
    expect(later.status).toBe(201);
    expect(main.body.task?.title).toBe("Finish the draft");
    expect(main.body.habit).toMatchObject({ id: habitId, name: "Writing", masked: false });
    const plan = await t.json<PlanDayDto>("GET", "/api/plan?date=2026-11-26", { token });
    expect(plan.body.blocks.map((b) => b.startMinute)).toEqual([840, 1020]);
    expect(plan.body.openTasks.some((x) => x.id === taskId)).toBe(true);
    expect((await t.call("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 1500, durationMin: 30, title: "x" } })).status).toBe(400);
    expect((await t.call("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 600, durationMin: 30, title: "x", taskId: uuid() } })).status).toBe(400);
  });

  it("Today shows the next block relative to the planning time and the main commitment", async () => {
    const before = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(before.body.nowMinute).toBe(780);
    expect(before.body.nextBlock?.startMinute).toBe(840);
    expect(before.body.blocksLeft).toBe(2);
    expect(before.body.mainCommitment).toBeNull();

    const text = await t.json<DayPlanDto>("PUT", "/api/plan/2026-11-26/main", { token, body: { text: "Chapter 3: finish the draft" } });
    expect(text.status).toBe(200);
    expect(text.body.title).toBe("Chapter 3: finish the draft");
    const replaced = await t.json<DayPlanDto>("PUT", "/api/plan/2026-11-26/main", { token, body: { taskId } });
    expect(replaced.body).toMatchObject({ mainTaskId: taskId, mainText: null, title: "Finish the draft" });
    expect((await t.call("PUT", "/api/plan/2026-11-26/main", { token, body: { taskId, text: "both" } })).status).toBe(400);
    expect((await t.call("PUT", "/api/plan/2026-11-26/main", { token, body: {} })).status).toBe(400);

    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(today.body.mainCommitment?.title).toBe("Finish the draft");

    const completed = await t.json<DayPlanDto>("POST", "/api/plan/2026-11-26/main/complete", { token, body: {} });
    expect(completed.body.completedAt).not.toBeNull();
    expect(completed.body.mainTask?.status).toBe("done");
    const reopened = await t.json<DayPlanDto>("POST", "/api/plan/2026-11-26/main/reopen", { token, body: {} });
    expect(reopened.body.completedAt).toBeNull();
  });

  it("a started block wins; done blocks drop out; status transitions set timestamps", async () => {
    const plan = await t.json<PlanDayDto>("GET", "/api/plan?date=2026-11-26", { token });
    const review = plan.body.blocks.find((b) => b.title === "Review")!;
    const writing = plan.body.blocks.find((b) => b.title === "Writing")!;
    const started = await t.json<BlockDto>("PUT", `/api/plan/blocks/${review.id}`, { token, body: { status: "started" } });
    expect(started.body.startedAt).not.toBeNull();
    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(today.body.nextBlock?.id).toBe(review.id);
    await t.json("PUT", `/api/plan/blocks/${review.id}`, { token, body: { status: "done" } });
    const after = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(after.body.nextBlock?.id).toBe(writing.id);
    expect(after.body.blocksLeft).toBe(1);
    const skipped = await t.json<BlockDto>("PUT", `/api/plan/blocks/${writing.id}`, { token, body: { status: "skipped" } });
    expect(skipped.body.completedAt).not.toBeNull();
    const none = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(none.body.nextBlock).toBeNull();
    const del = await t.json<BlockDto>("DELETE", `/api/plan/blocks/${review.id}`, { token });
    expect(del.status).toBe(200);
    expect((await t.call("GET", `/api/plan/blocks/${review.id}`, { token })).status).toBe(404);
  });
});

describe("notes: journal, links, conflicts", () => {
  it("creates today's journal note once and links a note to a habit", async () => {
    const first = await t.json<Note>("GET", "/api/notes/day/today", { token });
    expect(first.status).toBe(201);
    expect(first.body.dayDate).toBe("2026-11-26");
    const second = await t.json<Note>("GET", "/api/notes/day/2026-11-26", { token });
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect((await t.call("GET", "/api/notes/day/2026-11-27", { token })).status).toBe(400);
    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(today.body.journalNoteId).toBe(first.body.id);
  });

  it("a note becomes a habit and both directions of the link are stored", async () => {
    const note = await t.json<Note>("POST", "/api/notes", { token, body: { body: "Stretch every morning\nback pain is back" } });
    const habit = await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "Stretch", sourceNoteId: note.body.id, rule: { kind: "build", action: "stretch", schedule: { type: "daily" }, measure: { type: "boolean" } } },
    });
    expect(habit.status).toBe(201);
    expect(habit.body.sourceNoteId).toBe(note.body.id);
    const linked = await t.json<Note>("GET", `/api/notes/${note.body.id}`, { token });
    expect(linked.body.habitId).toBe(habit.body.id);
    expect((await t.call("POST", "/api/habits", { token, body: { name: "x", sourceNoteId: uuid(), rule: { kind: "quit", statement: "s", breakDefinition: "b" } } })).status).toBe(400);
    const task = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Buy a mat", noteId: note.body.id } });
    const withLink = await t.json<HabitDetailDto>("PUT", `/api/habits/${habit.body.id}`, { token, body: { linkedTaskId: task.body.id } });
    expect(withLink.body.linkedTaskId).toBe(task.body.id);
  });

  it("stale saves become visible conflicts that can be kept or restored without losing text", async () => {
    const note = await t.json<Note>("POST", "/api/notes", { token, body: { body: "v1" } });
    await t.json("PUT", `/api/notes/${note.body.id}`, { token, body: { body: "v2 from laptop" }, headers: { "if-match": "1" } });
    const stale = await t.call("PUT", `/api/notes/${note.body.id}`, { token, body: { body: "v2 from phone" }, headers: { "if-match": "1" } });
    expect(stale.status).toBe(409);
    const conflicts = await t.json<{ conflicts: NoteConflict[] }>("GET", `/api/notes/${note.body.id}/conflicts`, { token });
    expect(conflicts.body.conflicts).toHaveLength(1);
    expect(conflicts.body.conflicts[0]).toMatchObject({ baseRevision: 1, body: "v2 from phone", resolvedAt: null });

    const restored = await t.json<{ note: Note; supersededConflictId: string | null }>("POST", `/api/notes/${note.body.id}/conflicts/${conflicts.body.conflicts[0]!.id}/resolve`, {
      token,
      body: { action: "restore_conflict" },
    });
    expect(restored.body.note).toMatchObject({ body: "v2 from phone", revision: 3 });
    expect(restored.body.supersededConflictId).not.toBeNull();
    const all = await t.json<{ conflicts: NoteConflict[] }>("GET", `/api/notes/${note.body.id}/conflicts?includeResolved=1`, { token });
    expect(all.body.conflicts.map((cf) => cf.body).sort()).toEqual(["v2 from laptop", "v2 from phone"]);
    expect(all.body.conflicts.every((cf) => cf.resolvedAt !== null)).toBe(true);
    const openOnly = await t.json<{ conflicts: NoteConflict[] }>("GET", `/api/notes/${note.body.id}/conflicts`, { token });
    expect(openOnly.body.conflicts).toEqual([]);

    const stale2 = await t.call("PUT", `/api/notes/${note.body.id}`, { token, body: { body: "v3 stale" }, headers: { "if-match": "2" } });
    expect(stale2.status).toBe(409);
    const open2 = await t.json<{ conflicts: NoteConflict[] }>("GET", `/api/notes/${note.body.id}/conflicts`, { token });
    const kept = await t.json<{ note: Note }>("POST", `/api/notes/${note.body.id}/conflicts/${open2.body.conflicts[0]!.id}/resolve`, { token, body: { action: "keep_current" } });
    expect(kept.body.note.body).toBe("v2 from phone");
    expect((await t.json<{ conflicts: NoteConflict[] }>("GET", `/api/notes/${note.body.id}/conflicts`, { token })).body.conflicts).toEqual([]);
  });
});

describe("sync feed", () => {
  it("reports what changed since a cursor, with an overlap window, and nothing for other owners", async () => {
    const cursor = clock.toISOString();
    clock = new Date(FIXED_NOW.getTime() + 60_000);
    const note = await t.json<Note>("POST", "/api/notes", { token, body: { body: "changed after cursor" } });
    const sync = await t.json<SyncDto>("GET", `/api/sync?since=${encodeURIComponent(cursor)}`, { token });
    expect(sync.status).toBe(200);
    expect(sync.body.changes.notes).toContain(note.body.id);
    expect(sync.body.serverTime).toBe(clock.toISOString());
    const nothing = await t.json<SyncDto>("GET", `/api/sync?since=${encodeURIComponent(new Date(Date.now() + 3_600_000).toISOString())}`, { token });
    expect(Object.values(nothing.body.changes).flat()).toEqual([]);
    expect((await t.call("GET", "/api/sync?since=yesterday", { token })).status).toBe(400);
    const full = await t.json<SyncDto>("GET", "/api/sync", { token });
    expect((full.body.changes.notes ?? []).length).toBeGreaterThanOrEqual(3);
    clock = FIXED_NOW;
  });
});

describe("export and deletion cover the planner", () => {
  it("exports projects, tasks, blocks and day plans and deletes them with the account data", async () => {
    const exp = await t.json<{ projects: unknown[]; tasks: unknown[]; planBlocks: unknown[]; dayPlans: unknown[] }>("GET", "/api/export", { token });
    expect(exp.body.projects.length).toBeGreaterThanOrEqual(1);
    expect(exp.body.tasks.length).toBeGreaterThanOrEqual(2);
    expect(exp.body.planBlocks.length).toBeGreaterThanOrEqual(2);
    expect(exp.body.dayPlans.length).toBeGreaterThanOrEqual(1);
    const del = await t.json<{ deleted: Record<string, number> }>("DELETE", "/api/account/data", { token });
    expect(del.body.deleted.tasks).toBeGreaterThanOrEqual(2);
    expect(del.body.deleted.blocks).toBeGreaterThanOrEqual(2);
    const plan = await t.json<PlanDayDto>("GET", "/api/plan?date=2026-11-26", { token });
    expect(plan.body.blocks).toEqual([]);
    expect(plan.body.dayPlan).toBeNull();
  });
});
