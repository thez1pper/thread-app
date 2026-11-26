// Permanent habit deletion: the record goes, links from notes, tasks and blocks are cleared, nothing else is touched.
import type { BlockDto, HabitDetailDto, Note, TaskDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => FIXED_NOW });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("DELETE /api/habits/:id", () => {
  it("removes the habit and its own records, clears links elsewhere, and is owner-scoped", async () => {
    const note = await t.json<Note>("POST", "/api/notes", { token, body: { body: "Stretch idea" } });
    const habit = await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "Stretch", sourceNoteId: note.body.id, rule: { kind: "build", action: "stretch", schedule: { type: "daily" }, measure: { type: "boolean" } } },
    });
    const id = habit.body.id;
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: id, entryType: "build_done", localDate: "2026-11-26" } });
    await t.json("POST", `/api/habits/${id}/pauses`, { token, body: { from: "2026-11-30", to: "2026-12-01" } });
    const task = await t.json<TaskDto>("POST", "/api/tasks", { token, body: { title: "Buy a mat", habitId: id } });
    const block = await t.json<BlockDto>("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 480, durationMin: 15, title: "Stretch", habitId: id } });
    const keep = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Keep me", rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });

    // Another owner cannot delete it.
    expect((await t.call("DELETE", `/api/habits/${id}`, { token: await t.tokenFor("user_b") })).status).toBe(404);
    expect((await t.call("GET", `/api/habits/${id}`, { token })).status).toBe(200);

    const gone = await t.json<{ deleted: boolean; id: string }>("DELETE", `/api/habits/${id}`, { token });
    expect([gone.status, gone.body]).toEqual([200, { deleted: true, id }]);
    expect((await t.call("GET", `/api/habits/${id}`, { token })).status).toBe(404);
    expect((await t.call("DELETE", `/api/habits/${id}`, { token })).status).toBe(404);

    // Links are cleared, the linked records themselves stay.
    expect((await t.json<Note>("GET", `/api/notes/${note.body.id}`, { token })).body.habitId).toBeNull();
    expect((await t.json<{ tasks: TaskDto[] }>("GET", "/api/tasks?status=open", { token })).body.tasks.find((x) => x.id === task.body.id)?.habitId).toBeNull();
    expect((await t.json<BlockDto>("GET", `/api/plan/blocks/${block.body.id}`, { token })).body.habitId).toBeNull();

    // Nothing of the habit remains in the export; the other habit is untouched.
    const exp = await t.json<{ habits: Array<{ id: string }>; checkins: Array<{ habitId: string }>; habitPauses: Array<{ habitId: string }>; habitRuleVersions: Array<{ habitId: string }> }>("GET", "/api/export", { token });
    expect(exp.body.habits.map((h) => h.id)).toEqual([keep.body.id]);
    expect(exp.body.checkins.some((c) => c.habitId === id)).toBe(false);
    expect(exp.body.habitPauses.some((p) => p.habitId === id)).toBe(false);
    expect(exp.body.habitRuleVersions.some((v) => v.habitId === id)).toBe(false);
  });
});
