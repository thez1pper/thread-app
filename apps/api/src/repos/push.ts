// Web Push subscriptions (device credentials) and the reminder registry (owner id + time of day).
// Neither table holds any content.
import type { LocalDate } from "@thread/core";
import { schema, type Database, type Tx } from "@thread/db";
import { and, asc, eq, sql } from "drizzle-orm";

const { pushSubscriptions, reminders } = schema;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type ReminderRow = typeof reminders.$inferSelect;

export async function listPushSubscriptions(tx: Tx, ownerId: string): Promise<PushSubscriptionRow[]> {
  return tx.select().from(pushSubscriptions).where(eq(pushSubscriptions.ownerId, ownerId)).orderBy(asc(pushSubscriptions.createdAt));
}

/** Idempotent per endpoint: a browser re-subscribing after a key rotation updates its row. */
export async function upsertPushSubscription(tx: Tx, ownerId: string, input: { endpoint: string; p256dh: string; auth: string; label: string | null }): Promise<PushSubscriptionRow> {
  const [row] = await tx
    .insert(pushSubscriptions)
    .values({ ownerId, endpoint: input.endpoint, p256dh: input.p256dh, auth: input.auth, label: input.label })
    .onConflictDoUpdate({
      target: [pushSubscriptions.ownerId, pushSubscriptions.endpoint],
      set: { p256dh: input.p256dh, auth: input.auth, label: input.label, failures: 0 },
    })
    .returning();
  return row!;
}

export async function deletePushSubscription(tx: Tx, ownerId: string, id: string): Promise<PushSubscriptionRow | null> {
  const [row] = await tx
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.ownerId, ownerId), eq(pushSubscriptions.id, id)))
    .returning();
  return row ?? null;
}

/** A delivery result: success resets the failure count; failures accumulate until the subscription is dropped. */
export async function markPushResult(tx: Tx, ownerId: string, id: string, ok: boolean, at: Date): Promise<void> {
  await tx
    .update(pushSubscriptions)
    .set(ok ? { lastSentAt: at, failures: 0 } : { failures: sql`${pushSubscriptions.failures} + 1` })
    .where(and(eq(pushSubscriptions.ownerId, ownerId), eq(pushSubscriptions.id, id)));
}

export async function deleteAllPush(tx: Tx, ownerId: string): Promise<{ pushSubscriptions: number; reminders: number }> {
  const subs = await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.ownerId, ownerId)).returning({ id: pushSubscriptions.id });
  const rem = await tx.delete(reminders).where(eq(reminders.ownerId, ownerId)).returning({ ownerId: reminders.ownerId });
  return { pushSubscriptions: subs.length, reminders: rem.length };
}

export async function getReminder(tx: Tx, ownerId: string): Promise<ReminderRow | null> {
  const [row] = await tx.select().from(reminders).where(eq(reminders.ownerId, ownerId));
  return row ?? null;
}

export async function setReminder(tx: Tx, ownerId: string, minute: number | null): Promise<ReminderRow | null> {
  if (minute === null) {
    await tx.delete(reminders).where(eq(reminders.ownerId, ownerId));
    return null;
  }
  const [row] = await tx
    .insert(reminders)
    .values({ ownerId, minute })
    .onConflictDoUpdate({ target: reminders.ownerId, set: { minute, updatedAt: sql`now()` } })
    .returning();
  return row!;
}

export async function markReminderHandled(tx: Tx, ownerId: string, date: LocalDate): Promise<void> {
  await tx.update(reminders).set({ lastSentDate: date }).where(eq(reminders.ownerId, ownerId));
}

/** The whole registry, read outside any owner context: the scheduler's work list. */
export async function listReminderRegistry(db: Database): Promise<ReminderRow[]> {
  return db.select().from(reminders);
}
