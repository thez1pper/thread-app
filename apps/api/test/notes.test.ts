import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, NOTE_ID_1, NOTE_ID_2, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;

beforeAll(async () => {
  t = await createTestContext({ role: "app" });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("notes", () => {
  it("creates idempotently when the client supplies the id", async () => {
    const first = await t.json<{ id: string; revision: number }>("POST", "/api/notes", { token, body: { id: NOTE_ID_1, body: "hello" } });
    expect(first.status).toBe(201);
    expect(first.headers.get("etag")).toBe('"1"');
    const retry = await t.json<{ id: string; body: string }>("POST", "/api/notes", { token, body: { id: NOTE_ID_1, body: "hello" } });
    expect(retry.status).toBe(200);
    expect(retry.body).toMatchObject({ id: NOTE_ID_1, body: "hello" });
    const list = await t.json<{ notes: unknown[] }>("GET", "/api/notes", { token });
    expect(list.body.notes).toHaveLength(1);
  });

  it("requires If-Match on update", async () => {
    const res = await t.json("PUT", `/api/notes/${NOTE_ID_1}`, { token, body: { body: "v2" } });
    expect(res.status).toBe(428);
    expect(res.body).toMatchObject({ error: "precondition_required" });
  });

  it("applies an update with the current revision and bumps it", async () => {
    const res = await t.json<{ revision: number; body: string }>("PUT", `/api/notes/${NOTE_ID_1}`, {
      token,
      body: { body: "v2" },
      headers: { "if-match": '"1"' },
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ revision: 2, body: "v2" });
    expect(res.headers.get("etag")).toBe('"2"');
  });

  it("turns a stale save into a visible conflict and keeps both versions", async () => {
    const res = await t.json<{ error: string; current: { revision: number; body: string } }>("PUT", `/api/notes/${NOTE_ID_1}`, {
      token,
      body: { body: "stale text from the other device" },
      headers: { "if-match": "1" },
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("conflict");
    expect(res.body.current).toMatchObject({ revision: 2, body: "v2" });

    const exp = await t.json<{ noteConflicts: { noteId: string; baseRevision: number; body: string }[]; notes: { body: string }[] }>(
      "GET",
      "/api/export",
      { token },
    );
    expect(exp.body.notes.map((n) => n.body)).toEqual(["v2"]);
    expect(exp.body.noteConflicts).toHaveLength(1);
    expect(exp.body.noteConflicts[0]).toMatchObject({ noteId: NOTE_ID_1, baseRevision: 1, body: "stale text from the other device" });
  });

  it("soft-deletes idempotently and hides deleted notes by default", async () => {
    const del = await t.json<{ deletedAt: string | null; revision: number }>("DELETE", `/api/notes/${NOTE_ID_1}`, { token });
    expect(del.status).toBe(200);
    expect(del.body.deletedAt).not.toBeNull();
    expect(del.body.revision).toBe(3);
    const again = await t.json<{ revision: number }>("DELETE", `/api/notes/${NOTE_ID_1}`, { token });
    expect(again.status).toBe(200);
    expect(again.body.revision).toBe(3);
    expect((await t.call("GET", `/api/notes/${NOTE_ID_1}`, { token })).status).toBe(404);
    const list = await t.json<{ notes: unknown[] }>("GET", "/api/notes", { token });
    expect(list.body.notes).toEqual([]);
    const all = await t.json<{ notes: unknown[] }>("GET", "/api/notes?includeDeleted=1", { token });
    expect(all.body.notes).toHaveLength(1);
  });

  it("filters by since", async () => {
    await t.json("POST", "/api/notes", { token, body: { id: NOTE_ID_2, body: "recent" } });
    const future = await t.json<{ notes: unknown[] }>("GET", `/api/notes?since=${encodeURIComponent(new Date(Date.now() + 60_000).toISOString())}`, {
      token,
    });
    expect(future.body.notes).toEqual([]);
    const past = await t.json<{ notes: { id: string }[] }>("GET", `/api/notes?since=${encodeURIComponent(new Date(0).toISOString())}`, { token });
    expect(past.body.notes.map((n) => n.id)).toEqual([NOTE_ID_2]);
    expect((await t.call("GET", "/api/notes?since=yesterday", { token })).status).toBe(400);
  });

  it("validates input", async () => {
    expect((await t.call("POST", "/api/notes", { token, body: { body: "x".repeat(200_001) } })).status).toBe(400);
    const raw = await t.app.request("/api/notes", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{" });
    expect(raw.status).toBe(400);
    expect((await t.call("GET", "/api/notes/not-a-uuid", { token })).status).toBe(404);
    expect((await t.call("PUT", `/api/notes/${NOTE_ID_2}`, { token, body: { body: "x" }, headers: { "if-match": "zero" } })).status).toBe(400);
  });

  it("is visible from a second session of the same owner", async () => {
    const otherDevice = await t.tokenFor("user_a", { sid: "sess_laptop" });
    const res = await t.json<{ body: string }>("GET", `/api/notes/${NOTE_ID_2}`, { token: otherDevice });
    expect(res.status).toBe(200);
    expect(res.body.body).toBe("recent");
  });
});

describe("POST /api/notes/:id/restore (undo of a delete)", () => {
  it("brings a deleted note back with a new revision and refuses when nothing is deleted", async () => {
    const t = await createTestContext({ role: "app" });
    try {
      const token = await t.tokenFor("user_a");
      const other = await t.tokenFor("user_b");
      const id = crypto.randomUUID();
      const created = await t.json<{ revision: number }>("POST", "/api/notes", { token, body: { id, body: "Keep me" } });
      expect(created.status).toBe(201);
      const live = await t.json("POST", `/api/notes/${id}/restore`, { token });
      expect(live.status).toBe(404);
      await t.json("DELETE", `/api/notes/${id}`, { token });
      const listedWhileDeleted = await t.json<{ notes: Array<{ id: string }> }>("GET", "/api/notes", { token });
      expect(listedWhileDeleted.body.notes.map((n) => n.id)).not.toContain(id);
      // Another owner cannot restore it.
      const cross = await t.json("POST", `/api/notes/${id}/restore`, { token: other });
      expect(cross.status).toBe(404);
      const restored = await t.json<{ deletedAt: string | null; revision: number; body: string }>("POST", `/api/notes/${id}/restore`, { token });
      expect(restored.status).toBe(200);
      expect(restored.body.deletedAt).toBeNull();
      expect(restored.body.body).toBe("Keep me");
      expect(restored.body.revision).toBeGreaterThan(created.body.revision);
      const listed = await t.json<{ notes: Array<{ id: string }> }>("GET", "/api/notes", { token });
      expect(listed.body.notes.map((n) => n.id)).toContain(id);
    } finally {
      await t.close();
    }
  });

  it("restores a deleted journal note as an ordinary note when the day meanwhile has a new one", async () => {
    const t = await createTestContext({ role: "app" });
    try {
      const token = await t.tokenFor("user_a");
      const first = await t.json<{ id: string }>("GET", "/api/notes/day/today", { token });
      await t.json("DELETE", `/api/notes/${first.body.id}`, { token });
      const second = await t.json<{ id: string }>("GET", "/api/notes/day/today", { token });
      expect(second.body.id).not.toBe(first.body.id);
      const restored = await t.json<{ dayDate: string | null }>("POST", `/api/notes/${first.body.id}/restore`, { token });
      expect(restored.status).toBe(200);
      expect(restored.body.dayDate).toBeNull();
      const again = await t.json<{ id: string }>("GET", "/api/notes/day/today", { token });
      expect(again.body.id).toBe(second.body.id);
    } finally {
      await t.close();
    }
  });
});
