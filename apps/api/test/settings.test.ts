import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;

beforeAll(async () => {
  t = await createTestContext({ role: "app" });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("settings", () => {
  it("creates defaults on first access", async () => {
    const me = await t.json<{ ownerId: string; settings: { timezone: string; weekStart: number; revision: number } }>("GET", "/api/me", { token });
    expect(me.status).toBe(200);
    expect(me.body.ownerId).toBe(t.ownerA);
    expect(me.body.settings).toMatchObject({ timezone: "Europe/Berlin", weekStart: 1, revision: 1 });
  });

  it("rejects unknown time zones and empty patches", async () => {
    expect((await t.call("PUT", "/api/settings", { token, body: { timezone: "Mars/Olympus" } })).status).toBe(400);
    expect((await t.call("PUT", "/api/settings", { token, body: {} })).status).toBe(400);
    expect((await t.call("PUT", "/api/settings", { token, body: { weekStart: 9 } })).status).toBe(400);
  });

  it("updates and bumps the revision; stale If-Match conflicts", async () => {
    const upd = await t.json<{ weekStart: number; revision: number }>("PUT", "/api/settings", { token, body: { weekStart: 0 }, headers: { "if-match": "1" } });
    expect(upd.status).toBe(200);
    expect(upd.body).toMatchObject({ weekStart: 0, revision: 2 });
    const stale = await t.json<{ error: string; currentSettings: { revision: number } }>("PUT", "/api/settings", {
      token,
      body: { timezone: "UTC" },
      headers: { "if-match": "1" },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.currentSettings.revision).toBe(2);
    const current = await t.json<{ timezone: string }>("GET", "/api/settings", { token });
    expect(current.body.timezone).toBe("Europe/Berlin");
  });

  it("is shared across sessions of the same owner", async () => {
    const phone = await t.tokenFor("user_a", { sid: "sess_phone" });
    const laptop = await t.tokenFor("user_a", { sid: "sess_laptop" });
    await t.json("PUT", "/api/settings", { token: phone, body: { timezone: "Europe/Vienna" } });
    const seen = await t.json<{ timezone: string; revision: number }>("GET", "/api/settings", { token: laptop });
    expect(seen.body).toMatchObject({ timezone: "Europe/Vienna", revision: 3 });
  });
});
