// Owner isolation and integrity rules for the habit tables (phase 2).
import type { HabitRule } from "@thread/core";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { withOwnerTx } from "../src/client.js";
import { checkinRevisions, checkins, habitRuleVersions, habits } from "../src/schema.js";
import { createTestDb, type TestDb } from "../src/testing.js";

let db: TestDb;
let ownerA: string;
let ownerB: string;
let habitA: string;
const CLIENT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const rule: HabitRule = { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" };

async function rlsMessage(p: Promise<unknown>): Promise<string> {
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
    const [h] = await tx.insert(habits).values({ ownerId: ownerA, kind: "quit", name: "Focus", isPrivate: true, displayLabel: "Focus" }).returning();
    await tx.insert(habitRuleVersions).values({ ownerId: ownerA, habitId: h!.id, version: 1, effectiveFrom: "2026-11-01", rule });
    await tx.insert(checkins).values({ ownerId: ownerA, habitId: h!.id, clientEntryId: CLIENT_ID, entryType: "quit_kept", localDate: "2026-11-25" });
    return h!.id;
  });
});
afterAll(async () => {
  await db.close();
});

describe("habit tables", () => {
  it("round-trips planning dates as strings and rules as JSON", async () => {
    const [v] = await withOwnerTx(db.db, ownerA, (tx) => tx.select().from(habitRuleVersions).where(eq(habitRuleVersions.habitId, habitA)));
    expect(v?.effectiveFrom).toBe("2026-11-01");
    expect(typeof v?.effectiveFrom).toBe("string");
    expect(v?.rule).toEqual(rule);
    const [c] = await withOwnerTx(db.db, ownerA, (tx) => tx.select().from(checkins).where(eq(checkins.habitId, habitA)));
    expect(c?.localDate).toBe("2026-11-25");
    expect(c?.isLate).toBe(false);
  });

  it("hides A's habits, rules and check-ins from B – also by known id", async () => {
    await withOwnerTx(db.db, ownerB, async (tx) => {
      expect(await tx.select().from(habits)).toEqual([]);
      expect(await tx.select().from(habits).where(eq(habits.id, habitA))).toEqual([]);
      expect(await tx.select().from(habitRuleVersions).where(eq(habitRuleVersions.habitId, habitA))).toEqual([]);
      expect(await tx.select().from(checkins).where(eq(checkins.habitId, habitA))).toEqual([]);
      const upd = await tx.update(habits).set({ name: "pwned" }).where(eq(habits.id, habitA)).returning();
      expect(upd).toEqual([]);
    });
  });

  it("rejects rows that reference A's habit from B's context", async () => {
    const msg = await rlsMessage(
      withOwnerTx(db.db, ownerB, (tx) =>
        tx.insert(checkins).values({ ownerId: ownerB, habitId: habitA, clientEntryId: CLIENT_ID, entryType: "quit_kept", localDate: "2026-11-25" }),
      ),
    );
    // Either the RLS check or the FK (habit invisible → violates foreign key) must stop it.
    expect(msg).toMatch(/row-level security|foreign key/i);
  });

  it("client_entry_id is unique per owner but may repeat across owners", async () => {
    const dup = await rlsMessage(
      withOwnerTx(db.db, ownerA, (tx) =>
        tx.insert(checkins).values({ ownerId: ownerA, habitId: habitA, clientEntryId: CLIENT_ID, entryType: "quit_kept", localDate: "2026-11-26" }),
      ),
    );
    expect(dup).toMatch(/duplicate key/i);
    const habitB = await withOwnerTx(db.db, ownerB, async (tx) => {
      const [h] = await tx.insert(habits).values({ ownerId: ownerB, kind: "build", name: "Reading" }).returning();
      return h!.id;
    });
    const ok = await rlsMessage(
      withOwnerTx(db.db, ownerB, (tx) =>
        tx.insert(checkins).values({ ownerId: ownerB, habitId: habitB, clientEntryId: CLIENT_ID, entryType: "build_done", localDate: "2026-11-26", value: 1 }),
      ),
    );
    expect(ok).toBe("");
  });

  it("enforces value, kind and entry type constraints in the database", async () => {
    expect(
      await rlsMessage(
        withOwnerTx(db.db, ownerA, (tx) =>
          tx.insert(checkins).values({ ownerId: ownerA, habitId: habitA, clientEntryId: crypto.randomUUID(), entryType: "quit_kept", localDate: "2026-11-24", value: -1 }),
        ),
      ),
    ).toMatch(/check constraint/i);
    expect(
      await rlsMessage(withOwnerTx(db.db, ownerA, (tx) => tx.insert(habits).values({ ownerId: ownerA, kind: "other" as never, name: "x" }))),
    ).toMatch(/check constraint/i);
    expect(
      await rlsMessage(
        withOwnerTx(db.db, ownerA, (tx) =>
          tx.insert(checkins).values({ ownerId: ownerA, habitId: habitA, clientEntryId: crypto.randomUUID(), entryType: "nap" as never, localDate: "2026-11-24" }),
        ),
      ),
    ).toMatch(/check constraint/i);
  });

  it("keeps corrections as revisions and cascades on habit deletion", async () => {
    await withOwnerTx(db.db, ownerA, async (tx) => {
      const [c] = await tx.select().from(checkins).where(and(eq(checkins.habitId, habitA), eq(checkins.clientEntryId, CLIENT_ID)));
      await tx.insert(checkinRevisions).values({
        ownerId: ownerA,
        checkinId: c!.id,
        entryType: c!.entryType,
        localDate: c!.localDate,
        value: c!.value,
        note: c!.note,
        nextAction: c!.nextAction,
        reason: "wrong day",
      });
      await tx.update(checkins).set({ localDate: "2026-11-24", editedAt: new Date() }).where(eq(checkins.id, c!.id));
      const revs = await tx.select().from(checkinRevisions).where(eq(checkinRevisions.checkinId, c!.id));
      expect(revs).toHaveLength(1);
      expect(revs[0]?.localDate).toBe("2026-11-25");
    });
    await withOwnerTx(db.db, ownerA, (tx) => tx.delete(habits).where(eq(habits.id, habitA)));
    const left = await withOwnerTx(db.db, ownerA, async (tx) => ({
      versions: await tx.select().from(habitRuleVersions).where(eq(habitRuleVersions.habitId, habitA)),
      checkins: await tx.select().from(checkins).where(eq(checkins.habitId, habitA)),
      revisions: await tx.select().from(checkinRevisions),
    }));
    expect(left).toEqual({ versions: [], checkins: [], revisions: [] });
  });
});
