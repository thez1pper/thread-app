// "Need a reset?" sessions. A session changes no period and no streak; ending with `lapse` does NOT
// book a check-in – the break is logged separately and deliberately through the normal check-in.
import { localDateOf, ResetEndSchema, ResetStartSchema } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson, uuidParam } from "../lib/http.js";
import { getHabit } from "../repos/habits.js";
import { endReset, getReset, startReset } from "../repos/resets.js";
import { ensureSettings } from "../repos/settings.js";
import { createUrge } from "../repos/urges.js";
import { toResetDto, toUrgeDto } from "../services/habits.js";

export function resetStartRoute(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();
  r.post("/:id/reset", async (c) => {
    const ownerId = c.get("ownerId");
    const habitId = uuidParam(c, "id");
    const input = await parseJson(c, ResetStartSchema);
    const nowAt = now();
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const habit = await getHabit(tx, ownerId, habitId);
      if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
      if (habit.kind !== "quit") throw new ApiHttpError(400, "validation", "Reset plans exist for quit habits only");
      if (habit.archivedAt) throw new ApiHttpError(400, "validation", "This habit is archived");
      const settings = await ensureSettings(tx, ownerId);
      const chosenAction = input.chosenAction ?? habit.alternatives[0] ?? null;
      return startReset(tx, ownerId, { habitId, localDate: localDateOf(nowAt, settings.timezone), chosenAction, startedAt: nowAt });
    });
    return c.json({ session: toResetDto(result.row), created: result.created }, result.created ? 201 : 200);
  });
  return r;
}

export function resetsRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();

  r.post("/:id/end", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const input = await parseJson(c, ResetEndSchema);
    const nowAt = now();
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const ended = await endReset(tx, ownerId, id, input.outcome);
      if (ended.kind === "not_found") throw new ApiHttpError(404, "not_found", "Not found");
      if (ended.kind === "already_ended") throw new ApiHttpError(409, "conflict", "This reset already ended", { session: toResetDto(ended.row) });
      let urge = null;
      if (input.outcome === "urge_passed") {
        const settings = await ensureSettings(tx, ownerId);
        const created = await createUrge(tx, ownerId, {
          habitId: ended.row.habitId,
          clientEntryId: crypto.randomUUID(),
          localDate: localDateOf(nowAt, settings.timezone),
          note: input.note ?? null,
          viaReset: true,
          loggedAt: nowAt,
        });
        urge = toUrgeDto(created.row);
      }
      return { session: toResetDto(ended.row), urge };
    });
    return c.json(result);
  });

  r.get("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const row = await withOwnerTx(db, ownerId, (tx) => getReset(tx, ownerId, id));
    if (!row) throw new ApiHttpError(404, "not_found", "Not found");
    return c.json({ session: toResetDto(row) });
  });

  return r;
}
