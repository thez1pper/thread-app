// Phase 4 tables: projects, tasks, blocks, day plans and the cross links – isolation and integrity.
import type { HabitRule } from "@thread/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withOwnerTx } from "../src/client.js";
import { dayPlans, habitRuleVersions, habits, notes, planBlocks, projects, tasks } from "../src/schema.js";
import { createTestDb, type TestDb } from "../src/testing.js";

let db: TestDb;
let ownerA: string;
let ownerB: string;
let habitA: string;
let noteA: string;
let projectA: string;
let taskA: string;

async function failure(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "";
  } catch (e) {
    const err = e as { cause?: { message?: string }; message?: string };
    return err.cause?.message ?? err.message ?? String(e);
  }
}

beforeAll(async () => {
  db = await createTestDb();
  ownerA = await db.createOwner("user_a");
  ownerB = await db.createOwner("user_b");
  await db.asApp();
  await withOwnerTx(db.db, ownerA, async (tx) => {
    const rule: HabitRule = { kind: "build", action: "write", schedule: { type: "daily" }, measure: { type: "boolean" } };
    const [n] = await tx.insert(notes).values({ ownerId: ownerA, body: "Write every morning" }).returning();
    noteA = n!.id;
    const [h] = await tx.insert(habits).values({ ownerId: ownerA, kind: "build", name: "Writing", sourceNoteId: noteA }).returning();
    habitA = h!.id;
    await tx.insert(habitRuleVersions).values({ ownerId: ownerA, habitId: habitA, version: 1, effectiveFrom: "2026-11-01", rule });
    const [p] = await tx.insert(projects).values({ ownerId: ownerA, name: "Book" }).returning();
    projectA = p!.id;
    const [t] = await tx.insert(tasks).values({ ownerId: ownerA, projectId: projectA, title: "Chapter 3 draft", habitId: habitA, noteId: noteA }).returning();
    taskA = t!.id;
    await tx.update(habits).set({ linkedTaskId: taskA }).where(eq(habits.id, habitA));
    await tx.update(notes).set({ habitId: habitA, dayDate: "2026-11-26" }).where(eq(notes.id, noteA));
    await tx.insert(planBlocks).values({ ownerId: ownerA, localDate: "2026-11-26", startMinute: 840, durationMin: 90, title: "Writing", taskId: taskA, habitId: habitA });
    await tx.insert(dayPlans).values({ ownerId: ownerA, localDate: "2026-11-26", mainTaskId: taskA });
  });
});
afterAll(async () => {
  await db.close();
});

describe("planner tables", () => {
  it("links note → habit → task → block and keeps the links owner-bound", async () => {
    const row = await withOwnerTx(db.db, ownerA, async (tx) => {
      const [h] = await tx.select().from(habits).where(eq(habits.id, habitA));
      const [b] = await tx.select().from(planBlocks).where(eq(planBlocks.habitId, habitA));
      const [n] = await tx.select().from(notes).where(eq(notes.id, noteA));
      return { h, b, n };
    });
    expect(row.h?.sourceNoteId).toBe(noteA);
    expect(row.h?.linkedTaskId).toBe(taskA);
    expect(row.b?.taskId).toBe(taskA);
    expect(row.n?.habitId).toBe(habitA);
    expect(row.n?.dayDate).toBe("2026-11-26");
    const spoof = await failure(withOwnerTx(db.db, ownerB, (tx) => tx.insert(tasks).values({ ownerId: ownerB, title: "steal", projectId: projectA })));
    expect(spoof).toMatch(/foreign key/i);
    const spoofBlock = await failure(withOwnerTx(db.db, ownerB, (tx) => tx.insert(planBlocks).values({ ownerId: ownerB, localDate: "2026-11-26", startMinute: 0, durationMin: 30, title: "x", habitId: habitA })));
    expect(spoofBlock).toMatch(/foreign key/i);
    expect(await withOwnerTx(db.db, ownerB, (tx) => tx.select().from(tasks))).toEqual([]);
  });

  it("enforces one day plan per date with task OR text, and block/time constraints", async () => {
    const dup = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.insert(dayPlans).values({ ownerId: ownerA, localDate: "2026-11-26", mainText: "x" })));
    expect(dup).toMatch(/duplicate key/i);
    const both = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.insert(dayPlans).values({ ownerId: ownerA, localDate: "2026-11-27", mainTaskId: taskA, mainText: "x" })));
    expect(both).toMatch(/check constraint/i);
    const badMinute = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.insert(planBlocks).values({ ownerId: ownerA, localDate: "2026-11-26", startMinute: 1500, durationMin: 30, title: "x" })));
    expect(badMinute).toMatch(/check constraint/i);
    const badStatus = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.insert(tasks).values({ ownerId: ownerA, title: "x", status: "later" as never })));
    expect(badStatus).toMatch(/check constraint/i);
  });

  it("allows one journal note per day and re-use after deletion", async () => {
    const dup = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.insert(notes).values({ ownerId: ownerA, body: "second", dayDate: "2026-11-26" })));
    expect(dup).toMatch(/duplicate key/i);
    await withOwnerTx(db.db, ownerA, (tx) => tx.update(notes).set({ deletedAt: new Date() }).where(eq(notes.id, noteA)));
    const ok = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.insert(notes).values({ ownerId: ownerA, body: "second", dayDate: "2026-11-26" })));
    expect(ok).toBe("");
  });

  it("nulls only the link column when a parent disappears (never owner_id)", async () => {
    await withOwnerTx(db.db, ownerA, (tx) => tx.delete(projects).where(eq(projects.id, projectA)));
    const [t] = await withOwnerTx(db.db, ownerA, (tx) => tx.select().from(tasks).where(eq(tasks.id, taskA)));
    expect(t?.projectId).toBeNull();
    expect(t?.ownerId).toBe(ownerA);
    await withOwnerTx(db.db, ownerA, (tx) => tx.delete(tasks).where(eq(tasks.id, taskA)));
    const after = await withOwnerTx(db.db, ownerA, async (tx) => ({
      habit: (await tx.select().from(habits).where(eq(habits.id, habitA)))[0],
      block: (await tx.select().from(planBlocks).where(eq(planBlocks.habitId, habitA)))[0],
      plan: (await tx.select().from(dayPlans).where(eq(dayPlans.localDate, "2026-11-26")))[0],
    }));
    expect(after.habit?.linkedTaskId).toBeNull();
    expect(after.block?.taskId).toBeNull();
    expect(after.block?.ownerId).toBe(ownerA);
    expect(after.plan?.mainTaskId).toBeNull();
    expect(after.plan?.ownerId).toBe(ownerA);
  });
});
