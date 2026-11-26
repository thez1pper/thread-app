// Urge log: "the urge passed". Separate from check-ins – it never counts as kept and never as a lapse.
import { localDateOf, UrgeCreateSchema } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson, uuidParam } from "../lib/http.js";
import { getHabit } from "../repos/habits.js";
import { ensureSettings } from "../repos/settings.js";
import { createUrge, deleteUrge, getUrge } from "../repos/urges.js";
import { toUrgeDto } from "../services/habits.js";

export function urgesRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();

  /** Idempotent by client entry id. Only quit habits track urges. */
  r.put("/:clientEntryId", async (c) => {
    const ownerId = c.get("ownerId");
    const clientEntryId = uuidParam(c, "clientEntryId");
    const input = await parseJson(c, UrgeCreateSchema);
    const nowAt = now();
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const habit = await getHabit(tx, ownerId, input.habitId);
      if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
      if (habit.kind !== "quit") throw new ApiHttpError(400, "validation", "Urges are tracked for quit habits only");
      if (habit.archivedAt) throw new ApiHttpError(400, "validation", "This habit is archived");
      const settings = await ensureSettings(tx, ownerId);
      const today = localDateOf(nowAt, settings.timezone);
      if (input.localDate > today) throw new ApiHttpError(400, "validation", "Urges cannot be in the future");
      return createUrge(tx, ownerId, { habitId: habit.id, clientEntryId, localDate: input.localDate, note: input.note ?? null, viaReset: false, loggedAt: nowAt });
    });
    return c.json({ urge: toUrgeDto(result.row), created: result.kind === "created" }, result.kind === "created" ? 201 : 200);
  });

  r.delete("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const row = await withOwnerTx(db, ownerId, async (tx) => {
      const existing = await getUrge(tx, ownerId, id);
      if (!existing) throw new ApiHttpError(404, "not_found", "Not found");
      return deleteUrge(tx, ownerId, existing);
    });
    return c.json({ urge: toUrgeDto(row) });
  });

  return r;
}
