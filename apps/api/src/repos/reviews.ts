import type { LocalDate, ReviewSave } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { and, eq, sql } from "drizzle-orm";

const { reviews } = schema;
export type ReviewRow = typeof reviews.$inferSelect;

export async function getReview(tx: Tx, ownerId: string, weekStart: LocalDate): Promise<ReviewRow | null> {
  const [row] = await tx
    .select()
    .from(reviews)
    .where(and(eq(reviews.ownerId, ownerId), eq(reviews.weekStart, weekStart)));
  return row ?? null;
}

/** `at` is the application clock (D23): "reviewed on" must agree with the planning day the rest of the app computes. */
export async function saveReview(tx: Tx, ownerId: string, weekStart: LocalDate, patch: ReviewSave, at: Date): Promise<ReviewRow> {
  const existing = await getReview(tx, ownerId, weekStart);
  const values = {
    ...(patch.obstacle !== undefined ? { obstacle: patch.obstacle } : {}),
    ...(patch.change !== undefined ? { change: patch.change } : {}),
    ...(patch.changeKind !== undefined ? { changeKind: patch.changeKind } : {}),
    ...(patch.changeRefId !== undefined ? { changeRefId: patch.changeRefId } : {}),
    ...(patch.completed !== undefined ? { completedAt: patch.completed ? at : null } : {}),
    updatedAt: sql`now()`,
  };
  if (!existing) {
    const [row] = await tx
      .insert(reviews)
      .values({ ownerId, weekStart, ...values })
      .returning();
    return row!;
  }
  const [row] = await tx
    .update(reviews)
    .set(values)
    .where(and(eq(reviews.ownerId, ownerId), eq(reviews.weekStart, weekStart)))
    .returning();
  return row!;
}

export async function listReviews(tx: Tx, ownerId: string): Promise<ReviewRow[]> {
  return tx.select().from(reviews).where(eq(reviews.ownerId, ownerId)).orderBy(reviews.weekStart);
}

export async function deleteAllReviews(tx: Tx, ownerId: string): Promise<number> {
  const rows = await tx.delete(reviews).where(eq(reviews.ownerId, ownerId)).returning({ w: reviews.weekStart });
  return rows.length;
}
