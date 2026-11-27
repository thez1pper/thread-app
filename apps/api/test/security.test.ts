// Authorization matrix. Runs twice: with row level security enforced and with it bypassed,
// so that database policies and repository filters are each proven to hold on their own.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, NOTE_ID_1, RANDOM_ID, WEB_ORIGIN, type Role, type TestContext } from "./helpers.js";

interface Route {
  method: string;
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
}

const HABIT_ID = "33333333-3333-4333-8333-333333333333";
const CHECKIN_CLIENT_ID = "44444444-4444-4444-8444-444444444444";
const quitRule = { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" };

const protectedRoutes: Route[] = [
  { method: "GET", path: "/api/me" },
  { method: "GET", path: "/api/settings" },
  { method: "PUT", path: "/api/settings", body: { weekStart: 0 } },
  { method: "GET", path: "/api/notes" },
  { method: "POST", path: "/api/notes", body: { body: "x" } },
  { method: "GET", path: `/api/notes/${NOTE_ID_1}` },
  { method: "PUT", path: `/api/notes/${NOTE_ID_1}`, body: { body: "x" }, headers: { "if-match": "1" } },
  { method: "DELETE", path: `/api/notes/${NOTE_ID_1}` },
  { method: "GET", path: "/api/habits" },
  { method: "POST", path: "/api/habits", body: { name: "Focus", rule: quitRule } },
  { method: "GET", path: `/api/habits/${HABIT_ID}` },
  { method: "PUT", path: `/api/habits/${HABIT_ID}`, body: { name: "x" } },
  { method: "DELETE", path: `/api/habits/${HABIT_ID}` },
  { method: "POST", path: `/api/habits/${HABIT_ID}/rules`, body: { rule: quitRule } },
  { method: "PUT", path: `/api/checkins/${CHECKIN_CLIENT_ID}`, body: { habitId: HABIT_ID, entryType: "quit_kept", localDate: "2026-11-26" } },
  { method: "POST", path: `/api/checkins/${HABIT_ID}/correction`, body: { note: "x" } },
  { method: "POST", path: `/api/checkins/${HABIT_ID}/reflection`, body: { nextAction: "x" } },
  { method: "DELETE", path: `/api/checkins/${HABIT_ID}` },
  { method: "PUT", path: `/api/urges/${CHECKIN_CLIENT_ID}`, body: { habitId: HABIT_ID, localDate: "2026-11-26" } },
  { method: "DELETE", path: `/api/urges/${HABIT_ID}` },
  { method: "POST", path: `/api/habits/${HABIT_ID}/reset`, body: {} },
  { method: "POST", path: `/api/resets/${HABIT_ID}/end`, body: { outcome: "dismissed" } },
  { method: "GET", path: `/api/resets/${HABIT_ID}` },
  { method: "POST", path: `/api/habits/${HABIT_ID}/pauses`, body: { from: "2026-11-26", to: "2026-11-27" } },
  { method: "PUT", path: `/api/pauses/${HABIT_ID}`, body: { to: "2026-11-27" } },
  { method: "DELETE", path: `/api/pauses/${HABIT_ID}` },
  { method: "GET", path: "/api/projects" },
  { method: "POST", path: "/api/projects", body: { name: "P" } },
  { method: "PUT", path: `/api/projects/${HABIT_ID}`, body: { name: "P" } },
  { method: "GET", path: "/api/tasks" },
  { method: "POST", path: "/api/tasks", body: { title: "T" } },
  { method: "PUT", path: `/api/tasks/${HABIT_ID}`, body: { title: "T" } },
  { method: "DELETE", path: `/api/tasks/${HABIT_ID}` },
  { method: "GET", path: "/api/plan?date=2026-11-26" },
  { method: "POST", path: "/api/plan/blocks", body: { localDate: "2026-11-26", startMinute: 600, durationMin: 30, title: "B" } },
  { method: "POST", path: "/api/plan/blocks/copy", body: { from: "2026-11-25", to: "2026-11-26" } },
  { method: "GET", path: `/api/plan/blocks/${HABIT_ID}` },
  { method: "PUT", path: `/api/plan/blocks/${HABIT_ID}`, body: { title: "B" } },
  { method: "DELETE", path: `/api/plan/blocks/${HABIT_ID}` },
  { method: "PUT", path: "/api/plan/2026-11-26/main", body: { text: "x" } },
  { method: "DELETE", path: "/api/plan/2026-11-26/main" },
  { method: "POST", path: "/api/plan/2026-11-26/main/complete", body: {} },
  { method: "GET", path: `/api/notes/${NOTE_ID_1}/conflicts` },
  { method: "POST", path: `/api/notes/${NOTE_ID_1}/conflicts/${HABIT_ID}/resolve`, body: { action: "keep_current" } },
  { method: "PUT", path: `/api/notes/${NOTE_ID_1}/meta`, body: { dayDate: "2026-11-26" } },
  { method: "GET", path: "/api/notes/day/today" },
  { method: "GET", path: "/api/sync" },
  { method: "GET", path: "/api/search?q=secret" },
  { method: "GET", path: "/api/push/status" },
  { method: "PUT", path: "/api/push/reminder", body: { minute: 1230 } },
  { method: "POST", path: "/api/push/subscriptions", body: { endpoint: "https://push.example.com/x", keys: { p256dh: "a", auth: "b" } } },
  { method: "DELETE", path: `/api/push/subscriptions/${HABIT_ID}` },
  { method: "POST", path: "/api/push/test", body: {} },
  { method: "GET", path: "/api/plan/week" },
  { method: "GET", path: "/api/review" },
  { method: "PUT", path: "/api/review/2026-11-23", body: { obstacle: "x" } },
  { method: "GET", path: `/api/habits/${HABIT_ID}/stats` },
  { method: "GET", path: "/api/today" },
  { method: "GET", path: "/api/export" },
  { method: "GET", path: "/api/export/notes.md" },
  { method: "POST", path: "/api/import", body: { mode: "merge", dryRun: true, document: { schemaVersion: 2 } } },
  { method: "DELETE", path: "/api/account/data" },
  { method: "DELETE", path: "/api/account", body: { confirm: "DELETE" } },
];

describe.each<[string, Role]>([
  ["RLS enforced (application role)", "app"],
  ["RLS bypassed (superuser) – repository filters only", "admin"],
])("%s", (_label, role) => {
  let t: TestContext;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    t = await createTestContext({ role, now: () => FIXED_NOW });
    tokenA = await t.tokenFor("user_a");
    tokenB = await t.tokenFor("user_b");
    // Seed: owner A has a note and custom settings.
    const created = await t.json("POST", "/api/notes", { token: tokenA, body: { id: NOTE_ID_1, body: "A secret" } });
    expect(created.status).toBe(201);
    const s = await t.json("PUT", "/api/settings", { token: tokenA, body: { weekStart: 0 } });
    expect(s.status).toBe(200);
  });
  afterAll(async () => {
    await t.close();
  });

  describe("signed-out and invalid credentials", () => {
    it.each(protectedRoutes.map((r) => [r.method, r.path, r] as const))("%s %s → 401 without a token", async (_m, _p, r) => {
      const res = await t.call(r.method, r.path, { body: r.body, headers: r.headers });
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ error: "unauthorized" });
    });

    it("rejects garbage, expired, wrong-audience and wrong-issuer tokens", async () => {
      const expired = await t.tokenFor("user_a", { expiresInSeconds: -120 });
      const wrongAzp = await t.tokenFor("user_a", { azp: "https://evil.test" });
      const wrongIss = await t.tokenFor("user_a", { iss: "https://other-issuer.test" });
      for (const token of ["garbage", "a.b.c", expired, wrongAzp, wrongIss]) {
        for (const r of protectedRoutes) {
          const res = await t.call(r.method, r.path, { token, body: r.body, headers: r.headers });
          expect(res.status, `${r.method} ${r.path} with token ${token.slice(0, 12)}…`).toBe(401);
        }
      }
    });
  });

  describe("a valid identity that is not an owner", () => {
    it.each(protectedRoutes.map((r) => [r.method, r.path, r] as const))("%s %s → 403", async (_m, _p, r) => {
      const token = await t.tokenFor("user_zed");
      const res = await t.call(r.method, r.path, { token, body: r.body, headers: r.headers });
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ error: "not_an_owner" });
    });

    it("did not create any data for the stranger", async () => {
      await t.db.asAdmin();
      const rows = await t.db.raw.query<{ n: number }>("SELECT count(*)::int AS n FROM owners WHERE clerk_user_id = 'user_zed'");
      expect(rows[0]?.n).toBe(0);
      if (role === "app") await t.db.asApp();
    });
  });

  describe("a different owner with known record ids", () => {
    let habitA: string;
    let checkinA: string;

    beforeAll(async () => {
      const created = await t.json<{ id: string }>("POST", "/api/habits", { token: tokenA, body: { name: "Focus", rule: quitRule, isPrivate: true, displayLabel: "F" } });
      expect(created.status).toBe(201);
      habitA = created.body.id;
      const ck = await t.json<{ checkin: { id: string } }>("PUT", `/api/checkins/${CHECKIN_CLIENT_ID}`, {
        token: tokenA,
        body: { habitId: habitA, entryType: "quit_kept", localDate: "2026-11-26" },
      });
      expect(ck.status).toBe(201);
      checkinA = ck.body.checkin.id;
    });

    it("cannot read, update, re-rule or check in against A's habit", async () => {
      expect((await t.call("GET", `/api/habits/${habitA}`, { token: tokenB })).status).toBe(404);
      expect((await t.call("PUT", `/api/habits/${habitA}`, { token: tokenB, body: { name: "pwned" } })).status).toBe(404);
      expect((await t.call("POST", `/api/habits/${habitA}/rules`, { token: tokenB, body: { rule: quitRule } })).status).toBe(404);
      const ck = await t.call("PUT", `/api/checkins/${RANDOM_ID}`, { token: tokenB, body: { habitId: habitA, entryType: "quit_broke", localDate: "2026-11-26" } });
      expect(ck.status).toBe(404);
      expect((await t.call("POST", `/api/checkins/${checkinA}/correction`, { token: tokenB, body: { note: "pwned" } })).status).toBe(404);
      expect((await t.call("POST", `/api/checkins/${checkinA}/reflection`, { token: tokenB, body: { note: "pwned" } })).status).toBe(404);
      expect((await t.call("DELETE", `/api/checkins/${checkinA}`, { token: tokenB })).status).toBe(404);
      expect((await t.call("PUT", `/api/urges/${RANDOM_ID}`, { token: tokenB, body: { habitId: habitA, localDate: "2026-11-26" } })).status).toBe(404);
      expect((await t.call("POST", `/api/habits/${habitA}/reset`, { token: tokenB, body: {} })).status).toBe(404);
      const resetA = await t.json<{ session: { id: string } }>("POST", `/api/habits/${habitA}/reset`, { token: tokenA, body: {} });
      expect(resetA.status).toBe(201);
      expect((await t.call("POST", `/api/resets/${resetA.body.session.id}/end`, { token: tokenB, body: { outcome: "dismissed" } })).status).toBe(404);
      expect((await t.call("GET", `/api/resets/${resetA.body.session.id}`, { token: tokenB })).status).toBe(404);
      const todayB = await t.json<{ activeResets: unknown[] }>("GET", "/api/today", { token: tokenB });
      expect(todayB.body.activeResets).toEqual([]);
      expect((await t.call("POST", `/api/resets/${resetA.body.session.id}/end`, { token: tokenA, body: { outcome: "dismissed" } })).status).toBe(200);

      // Planner references to A's records are rejected for B (400 "Unknown …", never a FK error).
      const projectA = await t.json<{ id: string }>("POST", "/api/projects", { token: tokenA, body: { name: "Book" } });
      const taskA = await t.json<{ id: string }>("POST", "/api/tasks", { token: tokenA, body: { title: "Chapter 3", projectId: projectA.body.id, habitId: habitA } });
      expect((await t.call("POST", `/api/tasks`, { token: tokenB, body: { title: "steal", projectId: projectA.body.id } })).status).toBe(400);
      expect((await t.call("POST", `/api/plan/blocks`, { token: tokenB, body: { localDate: "2026-11-26", startMinute: 600, durationMin: 30, title: "x", habitId: habitA } })).status).toBe(400);
      expect((await t.call("PUT", `/api/plan/2026-11-26/main`, { token: tokenB, body: { taskId: taskA.body.id } })).status).toBe(400);
      expect((await t.call("PUT", `/api/tasks/${taskA.body.id}`, { token: tokenB, body: { title: "pwned" } })).status).toBe(404);
      expect((await t.call("PUT", `/api/projects/${projectA.body.id}`, { token: tokenB, body: { name: "pwned" } })).status).toBe(404);
      const syncB = await t.json<{ changes: Record<string, string[]> }>("GET", "/api/sync", { token: tokenB });
      expect(Object.values(syncB.body.changes).flat()).not.toContain(habitA);
      expect(syncB.body.changes.tasks).toEqual([]);
      const list = await t.json<{ habits: unknown[] }>("GET", "/api/habits", { token: tokenB });
      expect(list.body.habits).toEqual([]);
      const today = await t.json<{ items: unknown[] }>("GET", "/api/today", { token: tokenB });
      expect(today.body.items).toEqual([]);
      const still = await t.json<{ name: string; streaks: { participation: number } }>("GET", `/api/habits/${habitA}`, { token: tokenA });
      expect(still.body.name).toBe("Focus");
      expect(still.body.streaks.participation).toBe(1);
    });

    it("cannot read, update or delete A's note", async () => {
      expect((await t.call("GET", `/api/notes/${NOTE_ID_1}`, { token: tokenB })).status).toBe(404);
      expect((await t.call("PUT", `/api/notes/${NOTE_ID_1}`, { token: tokenB, body: { body: "pwned" }, headers: { "if-match": "1" } })).status).toBe(404);
      expect((await t.call("DELETE", `/api/notes/${NOTE_ID_1}`, { token: tokenB })).status).toBe(404);
      const still = await t.json<{ body: string; revision: number }>("GET", `/api/notes/${NOTE_ID_1}`, { token: tokenA });
      expect(still.status).toBe(200);
      expect(still.body).toMatchObject({ body: "A secret", revision: 1 });
    });

    it("gets identical 404 responses for foreign and non-existent ids", async () => {
      const foreign = await t.json("GET", `/api/notes/${NOTE_ID_1}`, { token: tokenB });
      const missing = await t.json("GET", `/api/notes/${RANDOM_ID}`, { token: tokenB });
      expect(foreign.status).toBe(404);
      expect(missing.status).toBe(404);
      const strip = (b: unknown) => JSON.stringify(b, (k, v) => (k === "requestId" ? undefined : v));
      expect(strip(foreign.body)).toBe(strip(missing.body));
    });

    it("sees only their own notes, settings and export", async () => {
      const list = await t.json<{ notes: unknown[] }>("GET", "/api/notes", { token: tokenB });
      expect(list.body.notes).toEqual([]);
      const settings = await t.json<{ weekStart: number }>("GET", "/api/settings", { token: tokenB });
      expect(settings.body.weekStart).toBe(1);
      const exp = await t.json<{ notes: unknown[]; settings: { weekStart: number } }>("GET", "/api/export", { token: tokenB });
      expect(exp.body.notes).toEqual([]);
      expect(exp.body.settings.weekStart).toBe(1);
    });

    it("cannot inject a foreign owner id when creating a note", async () => {
      const res = await t.json<{ id: string }>("POST", "/api/notes", {
        token: tokenB,
        body: { body: "spoof", owner_id: t.ownerA, ownerId: t.ownerA },
      });
      expect(res.status).toBe(201);
      expect((await t.call("GET", `/api/notes/${res.body.id}`, { token: tokenB })).status).toBe(200);
      expect((await t.call("GET", `/api/notes/${res.body.id}`, { token: tokenA })).status).toBe(404);
      await t.db.asAdmin();
      const rows = await t.db.raw.query<{ owner_id: string }>("SELECT owner_id FROM notes WHERE id = $1", [res.body.id]);
      expect(rows[0]?.owner_id).toBe(t.ownerB);
      if (role === "app") await t.db.asApp();
    });

    it("deleting all of B's data leaves A untouched", async () => {
      await t.json("POST", "/api/habits", { token: tokenB, body: { name: "B habit", rule: quitRule } });
      const del = await t.json<{ deleted: { notes: number; habits: number } }>("DELETE", "/api/account/data", { token: tokenB });
      expect(del.status).toBe(200);
      expect(del.body.deleted.notes).toBe(1);
      expect(del.body.deleted.habits).toBe(1);
      const a = await t.json<{ body: string }>("GET", `/api/notes/${NOTE_ID_1}`, { token: tokenA });
      expect(a.status).toBe(200);
      expect(a.body.body).toBe("A secret");
      const aSettings = await t.json<{ weekStart: number }>("GET", "/api/settings", { token: tokenA });
      expect(aSettings.body.weekStart).toBe(0);
      const aHabits = await t.json<{ habits: { id: string }[] }>("GET", "/api/habits", { token: tokenA });
      expect(aHabits.body.habits.map((h) => h.id)).toEqual([habitA]);
      const exp = await t.json<{ habits: unknown[]; checkins: unknown[] }>("GET", "/api/export", { token: tokenA });
      expect(exp.body.habits).toHaveLength(1);
      expect(exp.body.checkins).toHaveLength(1);
    });
  });

  describe("token carriers", () => {
    it("accepts the token via X-Auth-Token when Authorization is missing or rewritten by a proxy", async () => {
      const viaAlt = await t.call("GET", "/api/me", { headers: { "x-auth-token": tokenA } });
      expect(viaAlt.status).toBe(200);
      const rewritten = await t.call("GET", "/api/me", { headers: { authorization: "Bearer proxy-injected-garbage", "x-auth-token": tokenA } });
      expect(rewritten.status).toBe(200);
      const bothBad = await t.call("GET", "/api/me", { headers: { authorization: "Bearer nope", "x-auth-token": "nope" } });
      expect(bothBad.status).toBe(401);
      const altGuest = await t.call("GET", "/api/me", { headers: { "x-auth-token": await t.tokenFor("user_zed") } });
      expect(altGuest.status).toBe(403);
    });
  });

  describe("transport hardening", () => {
    it("answers CORS preflight only for the configured web origin", async () => {
      const ok = await t.app.request("/api/notes", {
        method: "OPTIONS",
        headers: { origin: WEB_ORIGIN, "access-control-request-method": "GET", "access-control-request-headers": "authorization" },
      });
      expect(ok.status).toBe(204);
      expect(ok.headers.get("access-control-allow-origin")).toBe(WEB_ORIGIN);
      const bad = await t.app.request("/api/notes", {
        method: "OPTIONS",
        headers: { origin: "https://evil.test", "access-control-request-method": "GET" },
      });
      expect(bad.headers.get("access-control-allow-origin")).toBeNull();
    });

    it("marks every response as non-cacheable and carries a request id", async () => {
      for (const path of ["/health", "/api/me", "/nope"]) {
        const res = await t.call("GET", path, { token: tokenA });
        expect(res.headers.get("cache-control"), path).toBe("no-store");
        expect(res.headers.get("x-request-id"), path).toBeTruthy();
      }
    });
  });
});
