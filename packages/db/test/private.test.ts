// Phase 3 tables: urge logs and reset sessions – owner isolation and integrity rules.
import type { HabitRule } from "@thread/core";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withOwnerTx } from "../src/client.js";
import { habitRuleVersions, habits, resetSessions, settings, urgeLogs } from "../src/schema.js";
import { createTestDb, type TestDb } from "../src/testing.js";

let db: TestDb;
let ownerA: string;
let ownerB: string;
let habitA: string;
const rule: HabitRule = { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" };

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
  habitA = await withOwnerTx(db.db, ownerA, async (tx) => {
    const [h] = await tx
      .insert(habits)
      .values({ ownerId: ownerA, kind: "quit", name: "No porn", isPrivate: true, displayLabel: "Focus", reason: "my evenings back", alternatives: ["walk", "leave the room"] })
      .returning();
    await tx.insert(habitRuleVersions).values({ ownerId: ownerA, habitId: h!.id, version: 1, effectiveFrom: "2026-11-01", rule });
    return h!.id;
  });
});
afterAll(async () => {
  await db.close();
});

describe("habit commitment fields", () => {
  it("stores reason and alternatives on the habit and caps alternatives at three", async () => {
    const [h] = await withOwnerTx(db.db, ownerA, (tx) => tx.select().from(habits).where(eq(habits.id, habitA)));
    expect(h?.reason).toBe("my evenings back");
    expect(h?.alternatives).toEqual(["walk", "leave the room"]);
    const tooMany = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.update(habits).set({ alternatives: ["a", "b", "c", "d"] }).where(eq(habits.id, habitA))));
    expect(tooMany).toMatch(/check constraint/i);
  });

  it("defaults show_private_names to false", async () => {
    const [s] = await withOwnerTx(db.db, ownerA, async (tx) => {
      await tx.insert(settings).values({ ownerId: ownerA }).onConflictDoNothing();
      return tx.select().from(settings).where(eq(settings.ownerId, ownerA));
    });
    expect(s?.showPrivateNames).toBe(false);
  });
});

describe("urge logs and reset sessions", () => {
  it("are owner-scoped and cannot point at another owner's habit", async () => {
    await withOwnerTx(db.db, ownerA, (tx) => tx.insert(urgeLogs).values({ ownerId: ownerA, habitId: habitA, clientEntryId: crypto.randomUUID(), localDate: "2026-11-26" }));
    const seenByB = await withOwnerTx(db.db, ownerB, (tx) => tx.select().from(urgeLogs));
    expect(seenByB).toEqual([]);
    const spoof = await failure(
      withOwnerTx(db.db, ownerB, (tx) => tx.insert(urgeLogs).values({ ownerId: ownerB, habitId: habitA, clientEntryId: crypto.randomUUID(), localDate: "2026-11-26" })),
    );
    expect(spoof).toMatch(/foreign key/i);
    const spoofReset = await failure(withOwnerTx(db.db, ownerB, (tx) => tx.insert(resetSessions).values({ ownerId: ownerB, habitId: habitA, localDate: "2026-11-26" })));
    expect(spoofReset).toMatch(/foreign key/i);
  });

  it("allows at most one active reset session per habit and requires outcome with ended_at", async () => {
    await withOwnerTx(db.db, ownerA, (tx) => tx.insert(resetSessions).values({ ownerId: ownerA, habitId: habitA, localDate: "2026-11-26", chosenAction: "walk" }));
    const second = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.insert(resetSessions).values({ ownerId: ownerA, habitId: habitA, localDate: "2026-11-26" })));
    expect(second).toMatch(/duplicate key/i);
    const halfEnded = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.update(resetSessions).set({ endedAt: new Date() }).where(eq(resetSessions.habitId, habitA))));
    expect(halfEnded).toMatch(/check constraint/i);
    await withOwnerTx(db.db, ownerA, (tx) => tx.update(resetSessions).set({ endedAt: new Date(), outcome: "urge_passed" }).where(eq(resetSessions.habitId, habitA)));
    // A new session may start once the previous one ended.
    await withOwnerTx(db.db, ownerA, (tx) => tx.insert(resetSessions).values({ ownerId: ownerA, habitId: habitA, localDate: "2026-11-26" }));
    const rows = await withOwnerTx(db.db, ownerA, (tx) => tx.select().from(resetSessions).where(eq(resetSessions.habitId, habitA)));
    expect(rows).toHaveLength(2);
    const bad = await failure(withOwnerTx(db.db, ownerA, (tx) => tx.update(resetSessions).set({ endedAt: new Date(), outcome: "won" as never }).where(eq(resetSessions.habitId, habitA))));
    expect(bad).toMatch(/check constraint/i);
  });

  it("cascades when the habit is deleted", async () => {
    await withOwnerTx(db.db, ownerA, (tx) => tx.delete(habits).where(eq(habits.id, habitA)));
    const left = await withOwnerTx(db.db, ownerA, async (tx) => ({ urges: await tx.select().from(urgeLogs), resets: await tx.select().from(resetSessions) }));
    expect(left).toEqual({ urges: [], resets: [] });
  });
});
