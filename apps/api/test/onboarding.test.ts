// The introduction flag lives in the settings: finished once, on any device; resettable.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => FIXED_NOW });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("onboarding flag", () => {
  it("starts unset, is stamped with the application clock when finished, and can be cleared again", async () => {
    const me = await t.json<{ settings: { onboardingDoneAt: string | null; revision: number } }>("GET", "/api/me", { token });
    expect(me.body.settings.onboardingDoneAt).toBeNull();

    const done = await t.json<{ onboardingDoneAt: string | null; revision: number }>("PUT", "/api/settings", { token, body: { onboardingDone: true }, headers: { "if-match": String(me.body.settings.revision) } });
    expect(done.status).toBe(200);
    expect(done.body.onboardingDoneAt).toBe(FIXED_NOW.toISOString());
    expect(done.body.revision).toBe(me.body.settings.revision + 1);

    const cleared = await t.json<{ onboardingDoneAt: string | null }>("PUT", "/api/settings", { token, body: { onboardingDone: false } });
    expect(cleared.body.onboardingDoneAt).toBeNull();

    // Round trip through export/import keeps the flag.
    await t.json("PUT", "/api/settings", { token, body: { onboardingDone: true } });
    const exp = await t.json<{ settings: { onboardingDoneAt: string | null } }>("GET", "/api/export", { token });
    expect(exp.body.settings.onboardingDoneAt).toBe(FIXED_NOW.toISOString());
    await t.json("POST", "/api/import", { token, body: { mode: "replace", document: exp.body } });
    expect((await t.json<{ settings: { onboardingDoneAt: string | null } }>("GET", "/api/me", { token })).body.settings.onboardingDoneAt).toBe(FIXED_NOW.toISOString());
  });
});
