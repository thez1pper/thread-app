// Today v2: the agenda (all blocks, in order) and the reminder sources, with the usual masking.
import type { HabitDetailDto, TodayDto } from "@thread/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext, FIXED_NOW, type TestContext } from "./helpers.js";

let t: TestContext;
let token: string;
let clock = new Date("2026-11-24T12:00:00Z"); // Tue; FIXED_NOW is Thu 2026-11-26 13:00 Berlin
const uuid = () => crypto.randomUUID();

beforeAll(async () => {
  t = await createTestContext({ role: "app", now: () => clock });
  token = await t.tokenFor("user_a");
});
afterAll(async () => {
  await t.close();
});

describe("GET /api/today – agenda and reminders", () => {
  it("lists all blocks chronologically, names yesterday's unlogged habits (masked) and pauses ending soon", async () => {
    const run = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Run", rule: { kind: "quit", statement: "No skipping", breakDefinition: "A day without a run" } } });
    const read = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "Read", rule: { kind: "quit", statement: "Read", breakDefinition: "No pages" } } });
    const secret = await t.json<HabitDetailDto>("POST", "/api/habits", { token, body: { name: "No porn", isPrivate: true, displayLabel: "Focus", rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it" } } });
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: run.body.id, entryType: "quit_kept", localDate: "2026-11-24" } });
    clock = FIXED_NOW;

    await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 900, durationMin: 60, title: "Late block" } });
    await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-26", startMinute: 480, durationMin: 30, title: "Early block" } });
    await t.json("POST", "/api/plan/blocks", { token, body: { localDate: "2026-11-27", startMinute: 480, durationMin: 30, title: "Tomorrow" } });

    const view = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(view.body.blocks.map((b) => b.title)).toEqual(["Early block", "Late block"]);
    expect(view.body.nextBlock?.title).toBe("Late block");
    expect(view.body.blocksLeft).toBe(2);
    // Wednesday had no check-in for any of the three habits; the private one appears under its label only.
    expect(view.body.yesterdayUnlogged.map((x) => x.name).sort()).toEqual(["Focus", "Read", "Run"]);
    expect(JSON.stringify(view.body)).not.toContain("porn");
    expect(view.body.pausesEnding).toEqual([]);

    // A late entry for yesterday removes that habit from the reminder.
    await t.json("PUT", `/api/checkins/${uuid()}`, { token, body: { habitId: run.body.id, entryType: "quit_kept", localDate: "2026-11-25" } });
    const after = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(after.body.yesterdayUnlogged.map((x) => x.name).sort()).toEqual(["Focus", "Read"]);

    // Pauses: ending within two days are announced, later ones are not; the paused habit leaves the check-in list.
    await t.json("POST", `/api/habits/${read.body.id}/pauses`, { token, body: { from: "2026-11-26", to: "2026-11-27", reason: "travel" } });
    await t.json("POST", `/api/habits/${secret.body.id}/pauses`, { token, body: { from: "2026-11-26", to: "2026-12-05" } });
    const paused = await t.json<TodayDto>("GET", "/api/today", { token });
    expect(paused.body.pausesEnding).toEqual([{ habitId: read.body.id, name: "Read", until: "2026-11-27" }]);
    expect(paused.body.items.map((i) => i.habit.name)).toEqual(["Run"]);
    expect(JSON.stringify(paused.body)).not.toContain("porn");
  });
});
