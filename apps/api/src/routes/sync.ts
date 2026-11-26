import type { SyncDto } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { changesSince } from "../repos/sync.js";

/** `GET /api/sync?since=<ISO>` – which records changed since the cursor. Clients refetch exactly those. */
export function syncRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const sinceRaw = c.req.query("since");
    let since: Date | null = null;
    if (sinceRaw) {
      since = new Date(sinceRaw);
      if (Number.isNaN(since.getTime())) throw new ApiHttpError(400, "validation", "since must be an ISO timestamp");
    }
    const serverTime = now().toISOString();
    const changes = await withOwnerTx(db, ownerId, (tx) => changesSince(tx, ownerId, since));
    const body: SyncDto = { serverTime, since: since?.toISOString() ?? null, changes };
    return c.json(body);
  });
  return r;
}
