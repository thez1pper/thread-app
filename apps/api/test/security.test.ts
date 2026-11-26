// Authorization matrix. Runs twice: with row level security enforced and with it bypassed,
// so that database policies and repository filters are each proven to hold on their own.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, NOTE_ID_1, RANDOM_ID, WEB_ORIGIN, type Role, type TestContext } from "./helpers.js";

interface Route {
  method: string;
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
}

const protectedRoutes: Route[] = [
  { method: "GET", path: "/api/me" },
  { method: "GET", path: "/api/settings" },
  { method: "PUT", path: "/api/settings", body: { weekStart: 0 } },
  { method: "GET", path: "/api/notes" },
  { method: "POST", path: "/api/notes", body: { body: "x" } },
  { method: "GET", path: `/api/notes/${NOTE_ID_1}` },
  { method: "PUT", path: `/api/notes/${NOTE_ID_1}`, body: { body: "x" }, headers: { "if-match": "1" } },
  { method: "DELETE", path: `/api/notes/${NOTE_ID_1}` },
  { method: "GET", path: "/api/export" },
  { method: "DELETE", path: "/api/account/data" },
];

describe.each<[string, Role]>([
  ["RLS enforced (application role)", "app"],
  ["RLS bypassed (superuser) – repository filters only", "admin"],
])("%s", (_label, role) => {
  let t: TestContext;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    t = await createTestContext({ role });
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
      const del = await t.json<{ deleted: { notes: number } }>("DELETE", "/api/account/data", { token: tokenB });
      expect(del.status).toBe(200);
      expect(del.body.deleted.notes).toBe(1);
      const a = await t.json<{ body: string }>("GET", `/api/notes/${NOTE_ID_1}`, { token: tokenA });
      expect(a.status).toBe(200);
      expect(a.body.body).toBe("A secret");
      const aSettings = await t.json<{ weekStart: number }>("GET", "/api/settings", { token: tokenA });
      expect(aSettings.body.weekStart).toBe(0);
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
