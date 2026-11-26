import { localDateOf, type ActiveResetDto, type TodayDto, type TodayItemDto } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { listActiveResets } from "../repos/resets.js";
import { ensureSettings } from "../repos/settings.js";
import { loadHabits, toCheckinDto, toHabitDto, toResetDto } from "../services/habits.js";

/** Habits scheduled today with their current period, today's entries and any active reset plans. Private habits stay masked unless the owner chose otherwise. */
export function todayRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const nowAt = now();
    const dto = await withOwnerTx(db, ownerId, async (tx): Promise<TodayDto> => {
      const settings = await ensureSettings(tx, ownerId);
      const today = localDateOf(nowAt, settings.timezone);
      const requested = c.req.query("date");
      if (requested && requested !== today) throw new ApiHttpError(400, "validation", "Only today can be requested in this version");
      const [loaded, activeRows] = await Promise.all([loadHabits(tx, ownerId, settings, nowAt), listActiveResets(tx, ownerId)]);
      const unmask = settings.showPrivateNames;
      const byId = new Map(loaded.map((l) => [l.habit.id, l]));
      const items = loaded
        .filter((l) => l.ev.current !== null)
        .map(
          (l): TodayItemDto => ({
            habit: toHabitDto(l.habit, l.versions, l.ev, { unmask }),
            entries: l.entries.filter((e) => e.localDate >= l.ev.current!.start && e.localDate <= l.ev.current!.end).map((e) => toCheckinDto(e)),
          }),
        );
      const activeResets = activeRows.flatMap((row): ActiveResetDto[] => {
        const l = byId.get(row.habitId);
        if (!l) return [];
        const habit = toHabitDto(l.habit, l.versions, l.ev, { unmask });
        // Outside the detail page a masked habit reveals nothing but its label – not even the chosen action.
        const session = habit.masked ? { ...toResetDto(row), chosenAction: null } : toResetDto(row);
        return [{ session, habit }];
      });
      return { date: today, items, activeResets };
    });
    return c.json(dto);
  });
  return r;
}
