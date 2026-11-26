// Phase 6: backup import (validate → atomic apply), Markdown export, account deletion.
import type { ExportDocument, HabitDetailDto, ImportSummary, Note } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
const uuid = () => crypto.randomUUID();

async function seed(): Promise<{ habitId: string; noteId: string }> {
  const note = await t.json<Note>("POST", "/api/notes", { token, body: { body: "Stretch every morning\nback pain" } });
  const habit = await t.json<HabitDetailDto>("POST", "/api/habits", {
    token,
    body: { name: "Stretch", sourceNoteId: note.body.id, rule: { kind: "build", action: "stretch", schedule: { type: "daily" }, measure: { type: "boolean" } } },
  });
  await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: habit.body.id, entryType: "build_done", localDate: "2026-11-26" } });
  const project = await t.json<{ id: string }>("POST", "/api/projects", { token, body: { name: "Health" } });
  const task = await t.json<{ id: string }>("POST", "/api/tasks", { token, body: { title: "Buy a mat", projectId: project.body.id, habitId: habit.body.id, noteId: note.body.id } });
  await t.json("PUT", `/api/habits/${habit.body.id}`, { token, body: { linkedTaskId: task.body.id } });
  await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 420, durationMin: 15, title: "Stretch", habitId: habit.body.id, taskId: task.body.id } });
  await t.json("PUT", "/api/plan/2026-11-26/main", { token, body: { taskId: task.body.id } });
  await t.json("PUT", "/api/review/2026-11-23", { token, body: { obstacle: "mornings", change: "alarm 10 min earlier", changeKind: "none" } });
  await t.json("PUT", "/api/settings", { token, body: { weekStart: 0, timezone: "Europe/Vienna" } });
  return { habitId: habit.body.id, noteId: note.body.id };
}

const strip = (doc: ExportDocument) => JSON.stringify({ ...doc, exportedAt: undefined, settings: { ...doc.settings, revision: 0, updatedAt: "" } });

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => FIXED_NOW });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("backup import", () => {
  it("round-trips: export → delete everything → import (replace) → identical export", async () => {
    await seed();
    const before = await t.json<ExportDocument>("GET", "/api/export", { token });
    expect(before.body.habits).toHaveLength(1);
    const del = await t.json<{ deleted: Record<string, number> }>("DELETE", "/api/account/data", { token });
    expect(del.body.deleted.habits).toBe(1);
    const empty = await t.json<ExportDocument>("GET", "/api/export", { token });
    expect(empty.body.habits).toEqual([]);

    const dry = await t.json<ImportSummary>("POST", "/api/import", { token, body: { mode: "replace", dryRun: true, document: before.body } });
    expect(dry.status).toBe(200);
    expect(dry.body.problems).toEqual([]);
    expect(dry.body.counts.habits).toBe(1);
    const stillEmpty = await t.json<ExportDocument>("GET", "/api/export", { token });
    expect(stillEmpty.body.habits).toEqual([]); // dry run wrote nothing

    const imported = await t.json<ImportSummary>("POST", "/api/import", { token, body: { mode: "replace", document: before.body } });
    expect(imported.status).toBe(201);
    const after = await t.json<ExportDocument>("GET", "/api/export", { token });
    expect(strip(after.body)).toBe(strip(before.body));
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${before.body.habits[0]!.id as string}`, { token });
    expect(detail.body.streaks.participation).toBe(1);
    expect(detail.body.linkedTaskId).not.toBeNull();
    expect(detail.body.sourceNoteId).not.toBeNull();
  });

  it("merge upserts by id and keeps records the document does not mention", async () => {
    const extra = await t.json<Note>("POST", "/api/notes", { token, body: { body: "kept" } });
    const doc = await t.json<ExportDocument>("GET", "/api/export", { token });
    const renamed = { ...doc.body, habits: doc.body.habits.map((h) => ({ ...h, name: "Stretch (merged)" })), notes: doc.body.notes.filter((n) => n.id !== extra.body.id) };
    const res = await t.json<ImportSummary>("POST", "/api/import", { token, body: { mode: "merge", document: renamed } });
    expect(res.status).toBe(201);
    const habits = await t.json<{ habits: { name: string }[] }>("GET", "/api/habits", { token });
    expect(habits.body.habits.map((h) => h.name)).toEqual(["Stretch (merged)"]);
    const kept = await t.json<Note>("GET", `/api/notes/${extra.body.id}`, { token });
    expect(kept.status).toBe(200);
  });

  it("rejects invalid documents and dangling references without writing anything", async () => {
    const before = await t.json<ExportDocument>("GET", "/api/export", { token });
    const bad = await t.json<{ error: string; message: string }>("POST", "/api/import", { token, body: { mode: "merge", document: { schemaVersion: 7 } } });
    expect(bad.status).toBe(400);
    const dangling = await t.json<{ error: string; message: string }>("POST", "/api/import", {
      token,
      body: {
        mode: "merge",
        document: {
          schemaVersion: 2,
          checkins: [{ id: uuid(), habitId: uuid(), clientEntryId: uuid(), entryType: "quit_kept", localDate: "2026-11-26", recordedAt: "2026-11-26T10:00:00.000Z" }],
        },
      },
    });
    expect(dangling.status).toBe(400);
    expect(dangling.body.message).toMatch(/unknown habitId/);
    const kindMismatch = await t.json<{ message: string }>("POST", "/api/import", {
      token,
      body: {
        mode: "merge",
        document: {
          schemaVersion: 2,
          habits: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", kind: "quit", name: "X", createdAt: "2026-11-01T00:00:00.000Z" }],
          habitRuleVersions: [
            {
              id: uuid(),
              habitId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              version: 1,
              effectiveFrom: "2026-11-01",
              rule: { kind: "build", action: "x", schedule: { type: "daily" }, measure: { type: "boolean" } },
              createdAt: "2026-11-01T00:00:00.000Z",
            },
          ],
        },
      },
    });
    expect(kindMismatch.status).toBe(400);
    expect(kindMismatch.body.message).toMatch(/does not match/);
    const after = await t.json<ExportDocument>("GET", "/api/export", { token });
    expect(strip(after.body)).toBe(strip(before.body));
  });

  it("cannot smuggle another owner's rows: ids are bound to the caller", async () => {
    const tokenB = await t.tokenFor("user_b");
    const mine = await t.json<ExportDocument>("GET", "/api/export", { token });
    const res = await t.call("POST", "/api/import", { token: tokenB, body: { mode: "merge", document: { schemaVersion: 2, habits: mine.body.habits, habitRuleVersions: mine.body.habitRuleVersions } } });
    expect(res.status).toBeGreaterThanOrEqual(400);
    const stillMine = await t.json<{ habits: { id: string }[] }>("GET", "/api/habits", { token });
    expect(stillMine.body.habits.map((h) => h.id)).toEqual(mine.body.habits.map((h) => h.id));
    const notB = await t.json<{ habits: unknown[] }>("GET", "/api/habits", { token: tokenB });
    expect(notB.body.habits).toEqual([]);
  });
});

describe("markdown export", () => {
  it("writes every note with a warning header", async () => {
    const res = await t.call("GET", "/api/export/notes.md", { token });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/markdown/);
    const text = await res.text();
    expect(text).toContain("# Thread – notes export");
    expect(text).toContain("private text");
    expect(text).toContain("## Stretch every morning");
    expect(text).toContain("back pain");
  });
});

describe("account deletion", () => {
  it("requires confirmation, removes all data and the owner row, and reports the identity outcome", async () => {
    expect((await t.call("DELETE", "/api/account", { token, body: { confirm: "yes" } })).status).toBe(400);
    const res = await t.json<{ deleted: Record<string, number>; identityDeleted: boolean; identityWarning: string | null }>("DELETE", "/api/account", { token, body: { confirm: "DELETE" } });
    expect(res.status).toBe(200);
    expect(res.body.deleted.owner).toBe(1);
    expect(res.body.deleted.habits).toBe(1);
    expect(res.body.identityDeleted).toBe(false);
    expect(res.body.identityWarning).toMatch(/No identity provider/);
    // The identity is no longer an owner.
    expect((await t.call("GET", "/api/me", { token })).status).toBe(403);
    await t.db.asAdmin();
    const rows = await t.db.raw.query<{ n: number }>("SELECT count(*)::int AS n FROM owners WHERE clerk_user_id = 'user_a'");
    expect(rows[0]?.n).toBe(0);
    const left = await t.db.raw.query<{ n: number }>("SELECT count(*)::int AS n FROM habits");
    expect(left[0]?.n).toBe(0);
    await t.db.asApp();
  });
});
