// Reminders over Web Push: status, the daily time, this device's subscription, a test send.
// The server never learns more than an endpoint and two keys per device; notifications carry counts only.
import { PushSubscribeSchema, ReminderSetSchema, type PushStatusDto, type PushSubscriptionDto } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson, uuidParam } from "../lib/http.js";
import { deletePushSubscription, getReminder, listPushSubscriptions, setReminder, upsertPushSubscription, type PushSubscriptionRow } from "../repos/push.js";
import { sendToOwner, TEST_PAYLOAD, type PushSender } from "../services/reminders.js";

export function toPushSubscriptionDto(row: PushSubscriptionRow): PushSubscriptionDto {
  let host = "push service";
  try {
    host = new URL(row.endpoint).host;
  } catch {
    /* keep the generic label */
  }
  return { id: row.id, label: row.label, endpointHost: host, createdAt: row.createdAt.toISOString(), lastSentAt: row.lastSentAt?.toISOString() ?? null, failures: row.failures };
}

export function pushRoutes(db: Database, now: () => Date, push: { publicKey: string; send: PushSender } | null) {
  const r = new Hono<AppEnv>();

  r.get("/status", async (c) => {
    const ownerId = c.get("ownerId");
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<PushStatusDto> => {
      const [reminder, subs] = await Promise.all([getReminder(tx, ownerId), listPushSubscriptions(tx, ownerId)]);
      return { configured: push !== null, publicKey: push?.publicKey ?? null, reminder: reminder ? { minute: reminder.minute } : null, subscriptions: subs.map(toPushSubscriptionDto) };
    });
    return c.json(dto);
  });

  r.put("/reminder", async (c) => {
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, ReminderSetSchema);
    const row = await withOwnerTx(db, ownerId, (tx) => setReminder(tx, ownerId, input.minute));
    return c.json({ reminder: row ? { minute: row.minute } : null });
  });

  r.post("/subscriptions", async (c) => {
    if (!push) throw new ApiHttpError(400, "validation", "Reminders are not configured on this server");
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, PushSubscribeSchema);
    const row = await withOwnerTx(db, ownerId, (tx) => upsertPushSubscription(tx, ownerId, { endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, label: input.label ?? null }));
    return c.json(toPushSubscriptionDto(row), 201);
  });

  r.delete("/subscriptions/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const row = await withOwnerTx(db, ownerId, (tx) => deletePushSubscription(tx, ownerId, id));
    if (!row) throw new ApiHttpError(404, "not_found", "Not found");
    return c.json({ deleted: true, id });
  });

  /** Sends a fixed test text to every device of the owner – the quickest way to see that the chain works. */
  r.post("/test", async (c) => {
    if (!push) throw new ApiHttpError(400, "validation", "Reminders are not configured on this server");
    const ownerId = c.get("ownerId");
    const result = await withOwnerTx(db, ownerId, (tx) => sendToOwner(tx, ownerId, TEST_PAYLOAD, push.send, now()));
    return c.json(result);
  });

  return r;
}
