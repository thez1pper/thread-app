import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { deleteAllHabits } from "../repos/habits.js";
import { deleteAllNotes } from "../repos/notes.js";
import { deleteAllPlanner } from "../repos/planner.js";
import { deleteAllPush } from "../repos/push.js";
import { deleteAllReviews } from "../repos/reviews.js";
import { deleteSettings } from "../repos/settings.js";

export function accountRoutes(db: Database) {
  const r = new Hono<AppEnv>();
  /** Removes every record of the owner. The identity itself stays provisioned; account deletion follows in phase 6. */
  r.delete("/data", async (c) => {
    const ownerId = c.get("ownerId");
    const deleted = await withOwnerTx(db, ownerId, async (tx) => {
      const planner = await deleteAllPlanner(tx, ownerId);
      const reviews = await deleteAllReviews(tx, ownerId);
      const n = await deleteAllNotes(tx, ownerId);
      // Rule versions, check-ins, revisions, urges and resets cascade from habits.
      const habits = await deleteAllHabits(tx, ownerId);
      const push = await deleteAllPush(tx, ownerId);
      const settings = await deleteSettings(tx, ownerId);
      return { ...planner, ...n, habits, settings, reviews, ...push };
    });
    return c.json({ deleted });
  });
  return r;
}
