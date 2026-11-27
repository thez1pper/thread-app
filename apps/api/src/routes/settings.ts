import { SettingsUpdateSchema } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { etag, ifMatchRevision, parseJson } from "../lib/http.js";
import { toSettingsDto } from "../lib/serialize.js";
import { ensureSettings, updateSettings } from "../repos/settings.js";

export function settingsRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();

  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const row = await withOwnerTx(db, ownerId, (tx) => ensureSettings(tx, ownerId));
    c.header("ETag", etag(row.revision));
    return c.json(toSettingsDto(row));
  });

  r.put("/", async (c) => {
    const ownerId = c.get("ownerId");
    const patch = await parseJson(c, SettingsUpdateSchema);
    const ifMatch = ifMatchRevision(c, { required: false });
    const result = await withOwnerTx(db, ownerId, (tx) => updateSettings(tx, ownerId, patch, ifMatch, now()));
    if (result.kind === "stale") {
      throw new ApiHttpError(409, "conflict", "Settings changed elsewhere; reload and retry", { currentSettings: toSettingsDto(result.current) });
    }
    c.header("ETag", etag(result.row.revision));
    return c.json(toSettingsDto(result.row));
  });

  return r;
}
