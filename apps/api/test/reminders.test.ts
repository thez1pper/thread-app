// Daily reminders: state machine, counts-only text, delivery and cleanup – with a fake push sender.
import type { HabitDetailDto, PushStatusDto, PushSubscriptionDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PushGone, reminderState, reminderText, runReminderTick, type PushPayload, type PushTarget } from "../src/services/reminders.js";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

const berlin = { timezone: "Europe/Berlin", dayStartMinute: 0 };
const at = (iso: string) => new Date(iso);

describe("reminderState", () => {
  it("waits before the time, is due within two hours after it, is missed later, and is done once handled", () => {
    const r = { minute: 20 * 60 + 30, lastSentDate: null }; // 20:30 Berlin
    expect(reminderState(r, berlin, at("2026-11-26T18:00:00Z")).state).toBe("waiting"); // 19:00
    expect(reminderState(r, berlin, at("2026-11-26T19:45:00Z")).state).toBe("due"); // 20:45
    expect(reminderState(r, berlin, at("2026-11-26T22:00:00Z")).state).toBe("missed"); // 23:00
    expect(reminderState({ ...r, lastSentDate: "2026-11-26" }, berlin, at("2026-11-26T19:45:00Z")).state).toBe("done");
    expect(reminderState({ ...r, lastSentDate: "2026-11-25" }, berlin, at("2026-11-26T19:45:00Z"))).toEqual({ today: "2026-11-26", state: "due" });
  });

  it("treats a time before the day start as the planning day's late night", () => {
    const night = { timezone: "Europe/Berlin", dayStartMinute: 240 };
    const r = { minute: 60, lastSentDate: null }; // 01:00
    // 00:30 Berlin on the calendar night Nov 27→28 is planning day Nov 27, minute 24:30 – still waiting for 25:00.
    expect(reminderState(r, night, at("2026-11-27T23:30:00Z"))).toEqual({ today: "2026-11-27", state: "waiting" });
    expect(reminderState(r, night, at("2026-11-28T00:15:00Z"))).toEqual({ today: "2026-11-27", state: "due" }); // 01:15
  });
});

describe("reminderText", () => {
  it("names counts only and is silent when nothing is open", () => {
    expect(reminderText({ checkins: 2, blocks: 1, due: 0 })).toBe("2 check-ins open · 1 block left");
    expect(reminderText({ checkins: 1, blocks: 0, due: 3 })).toBe("1 check-in open · 3 tasks due");
    expect(reminderText({ checkins: 0, blocks: 0, due: 0 })).toBeNull();
  });
});

describe("delivery", () => {
  let t: TestContext;
  let token: string;
  let clock = FIXED_NOW; // Thu 2026-11-26 13:00 Berlin
  const sent: Array<{ endpoint: string; payload: PushPayload }> = [];
  const dead = new Set<string>();
  const send = async (target: PushTarget, payload: PushPayload) => {
    if (dead.has(target.endpoint)) throw new PushGone("gone");
    sent.push({ endpoint: target.endpoint, payload });
  };
  const logger = { info: () => {}, warn: () => {} };
  const tick = () => runReminderTick({ db: t.db.db, now: () => clock, send, logger });

  beforeAll(async () => {
    t = await createTestContext({ role: "app", now: () => clock, push: { publicKey: "test-public-key", send } });
    token = await t.tokenFor("user_a");
  });
  afterAll(async () => {
    await t.close();
  });

  it("registers a device, sends once per planning day with counts only, and cleans up dead subscriptions", async () => {
    const empty = await t.json<PushStatusDto>("GET", "/api/push/status", { token });
    expect(empty.body).toEqual({ configured: true, publicKey: "test-public-key", reminder: null, subscriptions: [] });

    await t.json("PUT", "/api/push/reminder", { token, body: { minute: 20 * 60 + 30 } });
    const sub = await t.json<PushSubscriptionDto>("POST", "/api/push/subscriptions", { token, body: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p", auth: "a" }, label: "Android · Chrome" } });
    expect(sub.status).toBe(201);
    expect(sub.body).toMatchObject({ label: "Android · Chrome", endpointHost: "fcm.googleapis.com", failures: 0 });
    // Re-subscribing with the same endpoint updates, never duplicates.
    await t.json("POST", "/api/push/subscriptions", { token, body: { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p2", auth: "a2" } } });
    expect((await t.json<PushStatusDto>("GET", "/api/push/status", { token })).body.subscriptions).toHaveLength(1);

    await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Secret habit name", rule: { kind: "quit", statement: "x", breakDefinition: "y" } } });
    await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 21 * 60, durationMin: 30, title: "Private block title" } });

    // 19:00: not yet.
    clock = at("2026-11-26T18:00:00Z");
    expect((await tick()).sent).toBe(0);
    // 20:45: due – one notification with counts only.
    clock = at("2026-11-26T19:45:00Z");
    expect(await tick()).toMatchObject({ owners: 1, sent: 1, removed: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.payload).toEqual({ title: "Thread", body: "1 check-in open · 1 block left", url: "/today", tag: "thread-daily" });
    expect(JSON.stringify(sent[0]!.payload)).not.toMatch(/Secret|Private/);
    // Same day again: nothing.
    clock = at("2026-11-26T20:30:00Z");
    expect((await tick()).sent).toBe(0);
    // Next day, too late (23:30): skipped silently, marked handled.
    clock = at("2026-11-27T22:30:00Z");
    expect(await tick()).toMatchObject({ sent: 0, skipped: 1 });
    // Day after, on time: sent again.
    clock = at("2026-11-28T19:40:00Z");
    expect((await tick()).sent).toBe(1);
    expect(sent).toHaveLength(2);
    const status = await t.json<PushStatusDto>("GET", "/api/push/status", { token });
    expect(status.body.subscriptions[0]?.lastSentAt).toBe(clock.toISOString());

    // A test send goes out immediately; a dead subscription is removed on the next delivery.
    const test = await t.json<{ sent: number; removed: number }>("POST", "/api/push/test", { token, body: {} });
    expect(test.body).toEqual({ sent: 1, removed: 0 });
    expect(sent[2]!.payload.tag).toBe("thread-test");
    dead.add("https://fcm.googleapis.com/fcm/send/abc");
    const gone = await t.json<{ sent: number; removed: number }>("POST", "/api/push/test", { token, body: {} });
    expect(gone.body).toEqual({ sent: 0, removed: 1 });
    expect((await t.json<PushStatusDto>("GET", "/api/push/status", { token })).body.subscriptions).toEqual([]);

    // Turning the reminder off empties the registry for this owner.
    await t.json("PUT", "/api/push/reminder", { token, body: { minute: null } });
    clock = at("2026-11-29T19:40:00Z");
    expect((await tick()).owners).toBe(0);
  });

  it("keeps devices per owner and rejects malformed subscriptions", async () => {
    const other = await t.tokenFor("user_b");
    await t.json("POST", "/api/push/subscriptions", { token, body: { endpoint: "https://push.example.com/mine", keys: { p256dh: "p", auth: "a" } } });
    expect((await t.json<PushStatusDto>("GET", "/api/push/status", { token: other })).body.subscriptions).toEqual([]);
    expect((await t.call("POST", "/api/push/subscriptions", { token, body: { endpoint: "not a url", keys: { p256dh: "p", auth: "a" } } })).status).toBe(400);
    expect((await t.call("PUT", "/api/push/reminder", { token, body: { minute: 1440 } })).status).toBe(400);
    const mine = (await t.json<PushStatusDto>("GET", "/api/push/status", { token })).body.subscriptions[0]!;
    expect((await t.call("DELETE", `/api/push/subscriptions/${mine.id}`, { token: other })).status).toBe(404);
    expect((await t.call("DELETE", `/api/push/subscriptions/${mine.id}`, { token })).status).toBe(200);
  });
});

describe("without VAPID keys", () => {
  it("reports reminders as unavailable and refuses subscriptions", async () => {
    const t2 = await createTestContext({ role: "app" });
    try {
      const token = await t2.tokenFor("user_a");
      expect((await t2.json<PushStatusDto>("GET", "/api/push/status", { token })).body).toMatchObject({ configured: false, publicKey: null });
      expect((await t2.call("POST", "/api/push/subscriptions", { token, body: { endpoint: "https://push.example.com/x", keys: { p256dh: "p", auth: "a" } } })).status).toBe(400);
      expect((await t2.call("POST", "/api/push/test", { token, body: {} })).status).toBe(400);
    } finally {
      await t2.close();
    }
  });
});
