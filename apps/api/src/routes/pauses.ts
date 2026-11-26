// Pauses: a labelled gap in the schedule (illness, travel). Paused days are neither met nor
// "not logged"; a pause never changes an existing check-in.
import { PauseCreateSchema, PauseUpdateSchema, type PauseDto } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson, uuidParam } from "../lib/http.js";
import { getHabit } from "../repos/habits.js";
import { createPause, deletePause, getPause, listPauses, overlapping, touchHabit, updatePauseEnd } from "../repos/pauses.js";
import { toPauseDto } from "../services/habits.js";

/** Mounted under /habits: POST /api/habits/:id/pauses */
export function pauseCreateRoute(db: Database) {
  const r = new Hono<AppEnv>();
  r.post("/:id/pauses", async (c) => {
    const ownerId = c.get("ownerId");
    const habitId = uuidParam(c, "id");
    const input = await parseJson(c, PauseCreateSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<PauseDto> => {
      const habit = await getHabit(tx, ownerId, habitId);
      if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
      if (habit.archivedAt) throw new ApiHttpError(400, "validation", "This habit is archived");
      const clash = overlapping(await listPauses(tx, ownerId, habitId), input.from, input.to);
      if (clash) throw new ApiHttpError(409, "conflict", `Overlaps the pause from ${clash.fromDate} to ${clash.toDate}`);
      const row = await createPause(tx, ownerId, { habitId, from: input.from, to: input.to, reason: input.reason ?? null });
      await touchHabit(tx, ownerId, habitId);
      return toPauseDto(row);
    });
    return c.json(dto, 201);
  });
  return r;
}

/** Mounted under /pauses: PUT /api/pauses/:id (new end date), DELETE /api/pauses/:id */
export function pausesRoutes(db: Database) {
  const r = new Hono<AppEnv>();

  r.put("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const input = await parseJson(c, PauseUpdateSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<PauseDto> => {
      const row = await getPause(tx, ownerId, id);
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
      if (input.to < row.fromDate) throw new ApiHttpError(400, "validation", `The pause starts on ${row.fromDate}; it cannot end before that`);
      const clash = overlapping(await listPauses(tx, ownerId, row.habitId), row.fromDate, input.to, row.id);
      if (clash) throw new ApiHttpError(409, "conflict", `Overlaps the pause from ${clash.fromDate} to ${clash.toDate}`);
      const updated = await updatePauseEnd(tx, ownerId, id, input.to);
      if (!updated) throw new ApiHttpError(404, "not_found", "Not found");
      await touchHabit(tx, ownerId, row.habitId);
      return toPauseDto(updated);
    });
    return c.json(dto);
  });

  r.delete("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<PauseDto> => {
      const row = await deletePause(tx, ownerId, id);
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
      await touchHabit(tx, ownerId, row.habitId);
      return toPauseDto(row);
    });
    return c.json({ pause: dto });
  });

  return r;
}
