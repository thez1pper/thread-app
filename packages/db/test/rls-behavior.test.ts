// Behavioural proof of owner isolation at the database layer (independent of the API).
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveOwnerId, withOwnerTx } from "../src/client.js";
import { notes, owners, settings } from "../src/schema.js";
import { createTestDb, type TestDb } from "../src/testing.js";

/** Drizzle wraps driver errors in DrizzleQueryError; the Postgres message lives in `cause`. */
async function expectRlsViolation(p: Promise<unknown>): Promise<void> {
  await expect(
    p.catch((e: unknown) => {
      const err = e as { cause?: { message?: string }; message?: string };
      throw new Error(err.cause?.message ?? err.message ?? String(e));
    }),
  ).rejects.toThrow(/row-level security/i);
}

let db: TestDb;
let ownerA: string;
let ownerB: string;
const NOTE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const NOTE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

beforeAll(async () => {
  db = await createTestDb();
  ownerA = await db.createOwner("user_a", "a@example.com");
  ownerB = await db.createOwner("user_b", "b@example.com");
  await db.asApp();
  await withOwnerTx(db.db, ownerA, async (tx) => {
    await tx.insert(notes).values({ id: NOTE_A, ownerId: ownerA, body: "A secret" });
    await tx.insert(settings).values({ ownerId: ownerA });
  });
  await withOwnerTx(db.db, ownerB, async (tx) => {
    await tx.insert(notes).values({ id: NOTE_B, ownerId: ownerB, body: "B secret" });
  });
});
afterAll(async () => {
  await db.close();
});

describe("owner isolation under RLS (application role)", () => {
  it("resolves identities to owner ids without an owner context", async () => {
    expect(await resolveOwnerId(db.raw, "user_a")).toBe(ownerA);
    expect(await resolveOwnerId(db.raw, "user_nobody")).toBeNull();
  });

  it("each owner sees only their own rows", async () => {
    const a = await withOwnerTx(db.db, ownerA, (tx) => tx.select({ body: notes.body }).from(notes));
    const b = await withOwnerTx(db.db, ownerB, (tx) => tx.select({ body: notes.body }).from(notes));
    expect(a).toEqual([{ body: "A secret" }]);
    expect(b).toEqual([{ body: "B secret" }]);
  });

  it("known ids of foreign rows cannot be read, updated or deleted", async () => {
    await withOwnerTx(db.db, ownerA, async (tx) => {
      expect(await tx.select().from(notes).where(eq(notes.id, NOTE_B))).toEqual([]);
      const upd = await tx.update(notes).set({ body: "pwned" }).where(eq(notes.id, NOTE_B)).returning({ id: notes.id });
      expect(upd).toEqual([]);
      const del = await tx.delete(notes).where(eq(notes.id, NOTE_B)).returning({ id: notes.id });
      expect(del).toEqual([]);
    });
    const stillB = await withOwnerTx(db.db, ownerB, (tx) => tx.select({ body: notes.body }).from(notes).where(eq(notes.id, NOTE_B)));
    expect(stillB).toEqual([{ body: "B secret" }]);
  });

  it("rows claiming a foreign owner_id are rejected by WITH CHECK", async () => {
    await expectRlsViolation(withOwnerTx(db.db, ownerA, (tx) => tx.insert(notes).values({ ownerId: ownerB, body: "spoof" })));
    await expectRlsViolation(
      withOwnerTx(db.db, ownerA, (tx) => tx.update(notes).set({ ownerId: ownerB }).where(eq(notes.id, NOTE_A))),
    );
    const untouched = await withOwnerTx(db.db, ownerA, (tx) => tx.select({ body: notes.body }).from(notes));
    expect(untouched).toEqual([{ body: "A secret" }]);
  });

  it("the owner context does not leak out of the transaction", async () => {
    await withOwnerTx(db.db, ownerA, (tx) => tx.select().from(notes));
    const rows = await db.raw.query<{ n: number }>("SELECT count(*)::int AS n FROM notes");
    expect(rows[0]?.n).toBe(0);
  });

  it("owners table exposes only the own row", async () => {
    const seen = await withOwnerTx(db.db, ownerA, (tx) => tx.select({ clerkUserId: owners.clerkUserId }).from(owners));
    expect(seen).toEqual([{ clerkUserId: "user_a" }]);
  });

  it("application role cannot write the owners allowlist", async () => {
    await expect(db.raw.query("INSERT INTO owners (clerk_user_id) VALUES ('user_c')")).rejects.toThrow(/permission denied/i);
  });

  it("optimistic revision check: a stale update affects no rows", async () => {
    await withOwnerTx(db.db, ownerA, async (tx) => {
      const fresh = await tx
        .update(notes)
        .set({ body: "v2", revision: 2 })
        .where(and(eq(notes.id, NOTE_A), eq(notes.revision, 1)))
        .returning({ revision: notes.revision });
      expect(fresh).toEqual([{ revision: 2 }]);
      const stale = await tx
        .update(notes)
        .set({ body: "stale", revision: 2 })
        .where(and(eq(notes.id, NOTE_A), eq(notes.revision, 1)))
        .returning({ revision: notes.revision });
      expect(stale).toEqual([]);
    });
  });
});
