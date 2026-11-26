import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { toSettingsDto } from "../lib/serialize.js";
import { ensureSettings } from "../repos/settings.js";

export function meRoutes(db: Database) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const row = await withOwnerTx(db, ownerId, (tx) => ensureSettings(tx, ownerId));
    return c.json({ ownerId, settings: toSettingsDto(row) });
  });
  return r;
}
