// Daily reminders over Web Push. The notification carries counts only – never a habit name, a note or a task
// title – and it is not sent at all when nothing is open. One reminder per owner and planning day.
import { planningDateOf, planningMinuteOf, type LocalDate } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import type { Logger } from "pino";
import { listBlocks, listTasks } from "../repos/planner.js";
import { deletePushSubscription, listPushSubscriptions, listReminderRegistry, markPushResult, markReminderHandled, type PushSubscriptionRow, type ReminderRow } from "../repos/push.js";
import { ensureSettings, type SettingsRow } from "../repos/settings.js";
import { loadHabits } from "./habits.js";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}
export type PushTarget = Pick<PushSubscriptionRow, "endpoint" | "p256dh" | "auth">;
/** Delivers one payload to one subscription. Throws PushGone when the push service says the subscription is dead. */
export type PushSender = (target: PushTarget, payload: PushPayload) => Promise<void>;

export class PushGone extends Error {
  override name = "PushGone";
}

/** Reminders are sent within this many minutes after the chosen time; later than that the day is skipped silently. */
export const REMINDER_WINDOW_MINUTES = 120;
/** A subscription is dropped after this many consecutive failures. */
export const MAX_PUSH_FAILURES = 5;

export type ReminderState = "waiting" | "due" | "missed" | "done";

/** Where today's reminder stands for an owner, in their planning day. */
export function reminderState(reminder: Pick<ReminderRow, "minute" | "lastSentDate">, settings: Pick<SettingsRow, "timezone" | "dayStartMinute">, now: Date): { today: LocalDate; state: ReminderState } {
  const today = planningDateOf(now, settings);
  if (reminder.lastSentDate === today) return { today, state: "done" };
  const minute = planningMinuteOf(now, settings);
  // A reminder time before the day start (e.g. 01:00 with a 04:00 day start) lies in the planning day's late night.
  const target = reminder.minute < (settings.dayStartMinute ?? 0) ? reminder.minute + 1440 : reminder.minute;
  if (minute < target) return { today, state: "waiting" };
  if (minute - target > REMINDER_WINDOW_MINUTES) return { today, state: "missed" };
  return { today, state: "due" };
}

export interface OpenCounts {
  checkins: number;
  blocks: number;
  due: number;
}

export async function openCounts(tx: Parameters<typeof loadHabits>[0], ownerId: string, settings: SettingsRow, now: Date): Promise<OpenCounts> {
  const today = planningDateOf(now, settings);
  const [loaded, blocks, openTasks] = await Promise.all([loadHabits(tx, ownerId, settings, now), listBlocks(tx, ownerId, { from: today, to: today }), listTasks(tx, ownerId, { status: "open" })]);
  return {
    checkins: loaded.filter((l) => l.ev.current?.state === "pending").length,
    blocks: blocks.filter((b) => b.status === "planned" || b.status === "started").length,
    due: openTasks.filter((t) => t.dueDate !== null && t.dueDate <= today).length,
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Counts only. Null when nothing is open – then no notification is sent. */
export function reminderText(c: OpenCounts): string | null {
  const parts = [c.checkins > 0 ? `${plural(c.checkins, "check-in")} open` : null, c.blocks > 0 ? `${plural(c.blocks, "block")} left` : null, c.due > 0 ? `${plural(c.due, "task")} due` : null].filter(Boolean);
  return parts.length === 0 ? null : parts.join(" · ");
}

export const TEST_PAYLOAD: PushPayload = { title: "Thread", body: "Reminders work on this device.", url: "/settings", tag: "thread-test" };

/** Sends to every subscription of the owner inside their transaction; dead or repeatedly failing ones are removed. */
export async function sendToOwner(tx: Parameters<typeof loadHabits>[0], ownerId: string, payload: PushPayload, send: PushSender, now: Date): Promise<{ sent: number; removed: number }> {
  let sent = 0;
  let removed = 0;
  for (const sub of await listPushSubscriptions(tx, ownerId)) {
    try {
      await send(sub, payload);
      await markPushResult(tx, ownerId, sub.id, true, now);
      sent++;
    } catch (err) {
      if (err instanceof PushGone || sub.failures + 1 >= MAX_PUSH_FAILURES) {
        await deletePushSubscription(tx, ownerId, sub.id);
        removed++;
      } else {
        await markPushResult(tx, ownerId, sub.id, false, now);
      }
    }
  }
  return { sent, removed };
}

export interface ReminderDeps {
  db: Database;
  now: () => Date;
  send: PushSender;
  logger: Pick<Logger, "info" | "warn">;
}

/** One pass over the registry. Logs counts only. */
export async function runReminderTick(deps: ReminderDeps): Promise<{ owners: number; sent: number; removed: number; skipped: number }> {
  const registry = await listReminderRegistry(deps.db);
  const now = deps.now();
  let sent = 0;
  let removed = 0;
  let skipped = 0;
  for (const entry of registry) {
    try {
      await withOwnerTx(deps.db, entry.ownerId, async (tx) => {
        const settings = await ensureSettings(tx, entry.ownerId);
        const { today, state } = reminderState(entry, settings, now);
        if (state === "waiting" || state === "done") return;
        if (state === "missed") {
          await markReminderHandled(tx, entry.ownerId, today);
          skipped++;
          return;
        }
        const body = reminderText(await openCounts(tx, entry.ownerId, settings, now));
        if (body !== null) {
          const result = await sendToOwner(tx, entry.ownerId, { title: "Thread", body, url: "/today", tag: "thread-daily" }, deps.send, now);
          sent += result.sent;
          removed += result.removed;
        }
        await markReminderHandled(tx, entry.ownerId, today);
      });
    } catch (err) {
      deps.logger.warn({ reason: err instanceof Error ? err.name : "unknown" }, "reminder tick failed for one owner");
    }
  }
  if (sent > 0 || removed > 0) deps.logger.info({ owners: registry.length, sent, removed, skipped }, "reminders sent");
  return { owners: registry.length, sent, removed, skipped };
}

/** Starts the once-a-minute scheduler; returns a stop function. Overlapping ticks are not started. */
export function startReminderScheduler(deps: ReminderDeps, intervalMs = 60_000): () => void {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await runReminderTick(deps);
    } finally {
      busy = false;
    }
  };
  const handle = setInterval(() => void tick(), intervalMs);
  handle.unref?.();
  void tick();
  return () => clearInterval(handle);
}

/** Real sender on top of web-push; VAPID keys come from the configuration. */
export async function createWebPushSender(vapid: { publicKey: string; privateKey: string; subject: string }): Promise<PushSender> {
  const webpush = await import("web-push");
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  return async (target, payload) => {
    try {
      await webpush.sendNotification({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, JSON.stringify(payload), { TTL: 60 * 60 * 6, urgency: "normal" });
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) throw new PushGone("subscription expired");
      throw err;
    }
  };
}
