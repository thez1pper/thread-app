// Phase 3: private habits, urge logs, reset sessions – honesty and privacy guarantees.
import type { HabitDetailDto, HabitDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

const NAME = "ZEBRA-PRIVATE-NAME-4711";
const REASON = "ZEBRA-REASON-my-evenings";
const ALT = "ZEBRA-ALT-leave-the-room";
const BREAK = "ZEBRA-BREAK-definition";
const uuid = () => crypto.randomUUID();

let t: TestContext;
let token: string;
let habitId: string;

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => FIXED_NOW });
  token = await t.tokenFor("user_a");
  const created = await t.json<HabitDetailDto>("POST", "/api/habits", {
    token,
    body: {
      name: NAME,
      isPrivate: true,
      displayLabel: "Focus",
      reason: REASON,
      alternatives: [ALT, "Go for a walk"],
      rule: { kind: "quit", statement: NAME, breakDefinition: BREAK },
    },
  });
  expect(created.status).toBe(201);
  habitId = created.body.id;
});
afterAll(async () => {
  await t.close();
});

describe("masking", () => {
  it("shows only the discreet label outside the detail page by default", async () => {
    const list = await t.json<{ habits: HabitDto[] }>("GET", "/api/habits", { token });
    const h = list.body.habits.find((x) => x.id === habitId)!;
    expect(h).toMatchObject({ name: "Focus", masked: true, rule: null, sentence: null, reason: null, alternatives: [] });
    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    const item = today.body.items.find((i) => i.habit.id === habitId)!;
    expect(item.habit.name).toBe("Focus");
    expect(JSON.stringify(today.body)).not.toContain("ZEBRA");
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(detail.body).toMatchObject({ name: NAME, masked: false, reason: REASON, alternatives: [ALT, "Go for a walk"] });
  });

  it("reveals names in lists and on Today only when the owner opts in", async () => {
    await t.json("PUT", "/api/settings", { token, body: { showPrivateNames: true } });
    const list = await t.json<{ habits: HabitDto[] }>("GET", "/api/habits", { token });
    expect(list.body.habits.find((x) => x.id === habitId)).toMatchObject({ name: NAME, masked: false, reason: REASON });
    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(today.body.items.find((i) => i.habit.id === habitId)?.habit.name).toBe(NAME);
    await t.json("PUT", "/api/settings", { token, body: { showPrivateNames: false } });
    const again = await t.json<{ habits: HabitDto[] }>("GET", "/api/habits", { token });
    expect(again.body.habits.find((x) => x.id === habitId)?.name).toBe("Focus");
  });

  it("caps alternatives at three and allows clearing the reason", async () => {
    expect((await t.call("PUT", `/api/habits/${habitId}`, { token, body: { alternatives: ["a", "b", "c", "d"] } })).status).toBe(400);
    const upd = await t.json<HabitDto>("PUT", `/api/habits/${habitId}`, { token, body: { reason: null, alternatives: [ALT] } });
    expect(upd.status).toBe(200);
    expect(upd.body).toMatchObject({ reason: null, alternatives: [ALT] });
    await t.json("PUT", `/api/habits/${habitId}`, { token, body: { reason: REASON, alternatives: [ALT, "Go for a walk"] } });
  });
});

describe("urges are not check-ins", () => {
  it("an urge log leaves the period pending and the streak unchanged, and counts in the detail", async () => {
    const before = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    const cid = uuid();
    const first = await t.json<{ urge: { id: string; viaReset: boolean }; created: boolean }>("PUT", `/api/urges/${cid}`, {
      token,
      body: { habitId, localDate: "2026-11-26", note: "evening, alone" },
    });
    expect(first.status).toBe(201);
    expect(first.body.urge.viaReset).toBe(false);
    const retry = await t.json<{ created: boolean }>("PUT", `/api/urges/${cid}`, { token, body: { habitId, localDate: "2026-11-26" } });
    expect(retry.status).toBe(200);
    expect(retry.body.created).toBe(false);

    const after = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(after.body.current?.state).toBe("pending");
    expect(after.body.streaks).toEqual(before.body.streaks);
    expect(after.body.allCounts).toEqual(before.body.allCounts);
    expect(after.body.urgeCounts).toEqual({ last7: 1, last30: 1 });
    expect(after.body.urges).toHaveLength(1);

    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    const item = today.body.items.find((i) => i.habit.id === habitId)!;
    expect(item.habit.current?.state).toBe("pending");
    expect(item.entries).toEqual([]);
  });

  it("rejects urges for non-quit habits and future dates", async () => {
    const build = await t.json<HabitDetailDto>("POST", "/api/habits", {
      token,
      body: { name: "Reading", rule: { kind: "build", action: "read", schedule: { type: "daily" }, measure: { type: "boolean" } } },
    });
    expect((await t.call("PUT", `/api/urges/${uuid()}`, { token, body: { habitId: build.body.id, localDate: "2026-11-26" } })).status).toBe(400);
    expect((await t.call("PUT", `/api/urges/${uuid()}`, { token, body: { habitId, localDate: "2026-11-27" } })).status).toBe(400);
  });

  it("soft-deletes an urge and drops it from the counts", async () => {
    const created = await t.json<{ urge: { id: string } }>("PUT", `/api/urges/${uuid()}`, { token, body: { habitId, localDate: "2026-11-25" } });
    const del = await t.json<{ urge: { deletedAt: string | null } }>("DELETE", `/api/urges/${created.body.urge.id}`, { token });
    expect(del.status).toBe(200);
    expect(del.body.urge.deletedAt).not.toBeNull();
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(detail.body.urgeCounts.last30).toBe(1);
  });
});

describe("reset sessions earn no credit", () => {
  it("start → visible on Today above the check-ins (masked) → idempotent start → end with urge_passed logs an urge", async () => {
    const start = await t.json<{ session: { id: string; chosenAction: string | null }; created: boolean }>("POST", `/api/habits/${habitId}/reset`, { token, body: {} });
    expect(start.status).toBe(201);
    expect(start.body.session.chosenAction).toBe(ALT);

    const today = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(today.body.activeResets).toHaveLength(1);
    expect(today.body.activeResets[0]!.habit.name).toBe("Focus");
    expect(today.body.activeResets[0]!.session.id).toBe(start.body.session.id);
    expect(JSON.stringify(today.body.activeResets)).not.toContain("ZEBRA");

    const again = await t.json<{ session: { id: string }; created: boolean }>("POST", `/api/habits/${habitId}/reset`, { token, body: { chosenAction: "walk" } });
    expect(again.status).toBe(200);
    expect(again.body.session.id).toBe(start.body.session.id);

    const detailDuring = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(detailDuring.body.activeReset?.id).toBe(start.body.session.id);
    expect(detailDuring.body.current?.state).toBe("pending");

    const end = await t.json<{ session: { outcome: string; endedAt: string | null }; urge: { viaReset: boolean } | null }>("POST", `/api/resets/${start.body.session.id}/end`, {
      token,
      body: { outcome: "urge_passed", note: "walked it off" },
    });
    expect(end.status).toBe(200);
    expect(end.body.session.outcome).toBe("urge_passed");
    expect(end.body.urge?.viaReset).toBe(true);

    const detailAfter = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(detailAfter.body.activeReset).toBeNull();
    expect(detailAfter.body.current?.state).toBe("pending"); // still no check-in
    expect(detailAfter.body.streaks.participation).toBe(0);
    expect(detailAfter.body.urgeCounts.last30).toBe(2);

    const todayAfter = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(todayAfter.body.activeResets).toEqual([]);
    expect((await t.call("POST", `/api/resets/${start.body.session.id}/end`, { token, body: { outcome: "dismissed" } })).status).toBe(409);
  });

  it("ending with lapse books no check-in; the break is a separate, deliberate check-in", async () => {
    const start = await t.json<{ session: { id: string } }>("POST", `/api/habits/${habitId}/reset`, { token, body: {} });
    const end = await t.json<{ urge: unknown }>("POST", `/api/resets/${start.body.session.id}/end`, { token, body: { outcome: "lapse" } });
    expect(end.status).toBe(200);
    expect(end.body.urge).toBeNull();
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(detail.body.current?.state).toBe("pending");
    expect(detail.body.entries).toEqual([]);

    const broke = await t.json<{ habit: HabitDto }>("PUT", `/api/checkins/${uuid()}`, {
      token,
      body: { habitId, entryType: "quit_broke", localDate: "2026-11-26", nextAction: "phone charges in the kitchen" },
    });
    expect(broke.status).toBe(201);
    expect(broke.body.habit.current?.state).toBe("missed");
    expect(broke.body.habit.streaks.participation).toBe(0);
    const after = await t.json<HabitDetailDto>("GET", `/api/habits/${habitId}`, { token });
    expect(after.body.urgeCounts.last30).toBe(2); // the earlier urges stay in the record
  });

  it("rejects resets for non-quit habits and invalid outcomes", async () => {
    const list = await t.json<{ habits: HabitDto[] }>("GET", "/api/habits", { token });
    const build = list.body.habits.find((h) => h.kind === "build")!;
    expect((await t.call("POST", `/api/habits/${build.id}/reset`, { token, body: {} })).status).toBe(400);
    const start = await t.json<{ session: { id: string } }>("POST", `/api/habits/${habitId}/reset`, { token, body: {} });
    expect((await t.call("POST", `/api/resets/${start.body.session.id}/end`, { token, body: { outcome: "won" } })).status).toBe(400);
    expect((await t.call("POST", `/api/resets/${start.body.session.id}/end`, { token, body: { outcome: "dismissed" } })).status).toBe(200);
  });
});

describe("the one question after a lapse", () => {
  it("adds the next action to a fresh lapse without a revision or an edited flag", async () => {
    const created = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Quit Q", rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });
    const broke = await t.json<{ checkin: { id: string } }>("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: created.body.id, entryType: "quit_broke", localDate: "2026-11-26" } });
    const reflected = await t.json<{ checkin: { nextAction: string | null; editedAt: string | null; revisions?: unknown[] } }>("POST", `/api/checkins/${broke.body.checkin.id}/reflection`, {
      token,
      body: { nextAction: "phone charges in the kitchen" },
    });
    expect(reflected.status).toBe(200);
    expect(reflected.body.checkin).toMatchObject({ nextAction: "phone charges in the kitchen", editedAt: null });
    expect(reflected.body.checkin.revisions ?? []).toEqual([]);
    expect((await t.call("POST", `/api/checkins/${broke.body.checkin.id}/reflection`, { token, body: {} })).status).toBe(400);
    const detail = await t.json<HabitDetailDto>("GET", `/api/habits/${created.body.id}`, { token });
    expect(detail.body.entries[0]).toMatchObject({ nextAction: "phone charges in the kitchen", editedAt: null });
    expect(detail.body.current?.state).toBe("missed");
  });
});

describe("privacy in logs and export", () => {
  it("never writes the private name, rule, reason or alternatives to the application logs", async () => {
    // Exercise success and error paths.
    await t.call("GET", `/api/habits/${habitId}?from=bad`, { token });
    await t.call("PUT", `/api/habits/${habitId}`, { token, body: {} });
    await t.call("POST", `/api/habits/${habitId}/rules`, { token, body: { rule: { kind: "quit", statement: NAME, breakDefinition: BREAK }, effectiveFrom: "2020-01-01" } });
    await t.call("GET", `/api/habits/${habitId}`, { token });
    await t.call("GET", "/api/today", { token });
    await t.call("GET", "/api/habits", { token });
    const all = t.logs.join("\n");
    expect(all.length).toBeGreaterThan(0);
    for (const secret of [NAME, REASON, ALT, BREAK, "Focus", "evening, alone", "walked it off"]) {
      expect(all, `log must not contain "${secret}"`).not.toContain(secret);
    }
  });

  it("includes urges and reset sessions in the owner's export", async () => {
    const exp = await t.json<{ urgeLogs: unknown[]; resetSessions: unknown[]; habits: { reason: string | null }[] }>("GET", "/api/export", { token });
    expect(exp.status).toBe(200);
    expect(exp.body.urgeLogs.length).toBeGreaterThanOrEqual(2);
    expect(exp.body.resetSessions.length).toBeGreaterThanOrEqual(3);
    expect(exp.body.habits.some((h) => h.reason === REASON)).toBe(true);
  });
});
