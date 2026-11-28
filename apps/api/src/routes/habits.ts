import { HabitCreateSchema, HabitUpdateSchema, LocalDateSchema, RuleVersionCreateSchema, planningDateOf, type HabitDto } from "@thread/core";
import { addDays } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson, uuidParam } from "../lib/http.js";
import { addRuleVersion, createHabit, deleteHabit, getHabit, latestRuleVersion, updateHabit } from "../repos/habits.js";
import { updateNoteMeta } from "../repos/notes.js";
import { ensureSettings } from "../repos/settings.js";
import { defaultRange, loadHabit, loadHabits, toHabitDetailDto, toHabitDto, toRuleVersionDto } from "../services/habits.js";
import { assertNote, assertTask } from "../services/planner.js";

export function habitsRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();

  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const includeArchived = c.req.query("includeArchived") === "1";
    const habits = await withOwnerTx(db, ownerId, async (tx) => {
      const settings = await ensureSettings(tx, ownerId);
      const loaded = await loadHabits(tx, ownerId, settings, now(), { includeArchived });
      return loaded.map((l): HabitDto => toHabitDto(l.habit, l.versions, l.ev, { unmask: settings.showPrivateNames }));
    });
    return c.json({ habits });
  });

  r.post("/", async (c) => {
    const ownerId = c.get("ownerId");
    const input = await parseJson(c, HabitCreateSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const settings = await ensureSettings(tx, ownerId);
      const today = planningDateOf(now(), settings);
      // A rule can start later (tomorrow, next week) but never retroactively – the record begins where the rule begins.
      const start = input.effectiveFrom ?? today;
      if (start < today) throw new ApiHttpError(400, "validation", "The start cannot be in the past");
      if (start > addDays(today, 60)) throw new ApiHttpError(400, "validation", "The start can be at most 60 days ahead");
      await Promise.all([assertNote(tx, ownerId, input.sourceNoteId), assertTask(tx, ownerId, input.linkedTaskId)]);
      const { habit } = await createHabit(tx, ownerId, {
        name: input.name,
        rule: input.rule,
        isPrivate: input.isPrivate,
        displayLabel: input.displayLabel ?? null,
        reason: input.reason?.trim() ? input.reason : null,
        alternatives: input.alternatives ?? [],
        sourceNoteId: input.sourceNoteId ?? null,
        linkedTaskId: input.linkedTaskId ?? null,
        effectiveFrom: start,
      });
      // A note that became a habit now belongs to it.
      if (input.sourceNoteId) await updateNoteMeta(tx, ownerId, input.sourceNoteId, { habitId: habit.id });
      const loaded = await loadHabit(tx, ownerId, habit, settings, now());
      return toHabitDetailDto(tx, ownerId, loaded, defaultRange(loaded.versions, today), settings.timezone);
    });
    return c.json(dto, 201);
  });

  r.get("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const fromQ = c.req.query("from");
    const toQ = c.req.query("to");
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      const habit = await getHabit(tx, ownerId, id);
      if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const today = planningDateOf(now(), settings);
      const versions = await loadHabit(tx, ownerId, habit, settings, now());
      const range = defaultRange(versions.versions, today);
      if (fromQ) range.from = parseDate(fromQ, "from");
      if (toQ) range.to = parseDate(toQ, "to");
      if (range.from > range.to) throw new ApiHttpError(400, "validation", "from must not be after to");
      const loaded = await loadHabit(tx, ownerId, habit, settings, now(), range);
      return toHabitDetailDto(tx, ownerId, loaded, range, settings.timezone);
    });
    return c.json(dto);
  });

  r.put("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const patch = await parseJson(c, HabitUpdateSchema);
    const dto = await withOwnerTx(db, ownerId, async (tx) => {
      await Promise.all([assertNote(tx, ownerId, patch.sourceNoteId), assertTask(tx, ownerId, patch.linkedTaskId)]);
      const updated = await updateHabit(tx, ownerId, id, patch);
      if (!updated) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const loaded = await loadHabit(tx, ownerId, updated, settings, now());
      return toHabitDto(loaded.habit, loaded.versions, loaded.ev, { unmask: true });
    });
    return c.json(dto);
  });

  /** Permanent deletion. Archiving is the reversible path; this removes the habit with its check-ins, urges, resets and pauses, and clears links from notes, tasks and blocks (database rules). */
  r.delete("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    await withOwnerTx(db, ownerId, async (tx) => {
      const row = await deleteHabit(tx, ownerId, id);
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
    });
    return c.json({ deleted: true, id });
  });

  /** New rule version; applies prospectively from `effectiveFrom` (default today). History keeps the old rule. */
  r.post("/:id/rules", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const input = await parseJson(c, RuleVersionCreateSchema);
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const habit = await getHabit(tx, ownerId, id);
      if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
      if (input.rule.kind !== habit.kind) throw new ApiHttpError(400, "validation", `Rule kind must stay "${habit.kind}"`);
      const settings = await ensureSettings(tx, ownerId);
      const today = planningDateOf(now(), settings);
      const effectiveFrom = input.effectiveFrom ?? today;
      if (effectiveFrom < today) throw new ApiHttpError(400, "validation", "Rule changes apply from today or later; history is never rewritten");
      const latest = await latestRuleVersion(tx, ownerId, id);
      if (latest && effectiveFrom < latest.effectiveFrom) {
        throw new ApiHttpError(400, "validation", `A later version already starts on ${latest.effectiveFrom}`);
      }
      const version = await addRuleVersion(tx, ownerId, id, { rule: input.rule, effectiveFrom });
      const loaded = await loadHabit(tx, ownerId, habit, settings, now());
      return { ruleVersion: toRuleVersionDto(version), habit: toHabitDto(loaded.habit, loaded.versions, loaded.ev, { unmask: true }) };
    });
    return c.json(result, 201);
  });

  return r;
}

function parseDate(value: string, name: string): string {
  const parsed = LocalDateSchema.safeParse(value);
  if (!parsed.success) throw new ApiHttpError(400, "validation", `${name} must be a calendar date (YYYY-MM-DD)`);
  return parsed.data;
}
