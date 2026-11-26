import { Hono } from "hono";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppEnv } from "../src/auth/middleware.js";
import { errorHandler } from "../src/lib/errors.js";
import { createLogger } from "../src/lib/logger.js";
import { rateLimit } from "../src/lib/rate-limit.js";
import { createTestContext, type TestContext } from "./helpers.js";

describe("development identity provider", () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext({ role: "app", devTokens: true });
    await t.db.createOwner(t.config.devOwnerClerkUserId, "owner@dev.local");
  });
  afterAll(async () => {
    await t.close();
  });

  it("issues an owner token that passes the gate and a guest token that is rejected", async () => {
    const owner = await t.json<{ token: string }>("POST", "/dev/token", { body: { user: "owner" } });
    expect(owner.status).toBe(200);
    expect((await t.call("GET", "/api/me", { token: owner.body.token })).status).toBe(200);

    const guest = await t.json<{ token: string }>("POST", "/dev/token", { body: { user: "guest" } });
    expect(guest.status).toBe(200);
    expect((await t.call("GET", "/api/me", { token: guest.body.token })).status).toBe(403);
  });

  it("is not mounted when no issuer is configured", async () => {
    const plain = await createTestContext({ role: "app" });
    try {
      expect((await plain.call("POST", "/dev/token", { body: { user: "owner" } })).status).toBe(404);
    } finally {
      await plain.close();
    }
  });
});

describe("rate limiting", () => {
  it("returns 429 once the bucket is empty and recovers as it refills", async () => {
    let now = 0;
    const app = new Hono<AppEnv>();
    app.onError(errorHandler(createLogger({ level: "silent" })));
    app.use(rateLimit({ capacity: 3, refillPerSecond: 1, keyFn: () => "k", now: () => now }));
    app.get("/", (c) => c.text("ok"));
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await app.request("/")).status);
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
    now += 2000;
    expect((await app.request("/")).status).toBe(200);
    expect((await app.request("/")).status).toBe(200);
    expect((await app.request("/")).status).toBe(429);
  });
});
