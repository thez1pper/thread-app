import {
  CheckinCorrectionSchema,
  CheckinCreateSchema,
  CheckinDeleteSchema,
  CheckinReflectionSchema,
  entryTypeMatchesKind,
  entryTypeNeedsValue,
  isLateEntry,
  localDateOf,
  ruleVersionOn,
  type CheckinResultDto,
  type EntryType,
  type HabitKind,
} from "@thread/core";
import { withOwnerTx, type Database, type Tx } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { ApiHttpError } from "../lib/errors.js";
import { parseJson, uuidParam } from "../lib/http.js";
import { correctCheckin, createCheckin, deleteCheckin, getCheckin, listRevisions, reflectCheckin, type CheckinRow } from "../repos/checkins.js";
import { listPauses } from "../repos/pauses.js";
import { getHabit, listRuleVersions, type HabitRow } from "../repos/habits.js";
import { ensureSettings, type SettingsRow } from "../repos/settings.js";
import { loadHabit, toCheckinDto, toHabitDto, toRuleVersions } from "../services/habits.js";

function validateEntry(kind: HabitKind, entryType: EntryType, value: number | null, measureIsBoolean: boolean): number | null {
  if (!entryTypeMatchesKind(kind, entryType)) throw new ApiHttpError(400, "validation", `Entry type "${entryType}" does not fit a ${kind} habit`);
  const need = entryTypeNeedsValue(entryType);
  if (need === "none") return null;
  if (need === "required" && value === null) throw new ApiHttpError(400, "validation", `Entry type "${entryType}" needs a value`);
  if (entryType === "build_done") {
    if (measureIsBoolean) return null;
    if (value === null) throw new ApiHttpError(400, "validation", "This habit is measured; log a value");
  }
  return value;
}

async function habitContext(tx: Tx, ownerId: string, habitId: string, settings: SettingsRow, now: Date, localDate: string) {
  const habit = await getHabit(tx, ownerId, habitId);
  if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
  if (habit.archivedAt) throw new ApiHttpError(400, "validation", "This habit is archived");
  const versions = await listRuleVersions(tx, ownerId, habitId);
  const today = localDateOf(now, settings.timezone);
  if (localDate > today) throw new ApiHttpError(400, "validation", "Entries cannot be in the future");
  const ruleVersion = ruleVersionOn(toRuleVersions(versions), localDate);
  if (!ruleVersion) throw new ApiHttpError(400, "validation", `This habit starts on ${versions[0]?.effectiveFrom ?? today}`);
  // A paused day is not scheduled: nothing can be logged for it, so a pause can never be used to log around the record.
  const pauses = await listPauses(tx, ownerId, habitId);
  if (pauses.some((p) => p.fromDate <= localDate && localDate <= p.toDate)) throw new ApiHttpError(400, "validation", "This day is paused for this habit");
  return { habit, versions, today, rule: ruleVersion.rule };
}

async function resultFor(tx: Tx, ownerId: string, habit: HabitRow, settings: SettingsRow, now: Date, row: CheckinRow, created: boolean): Promise<CheckinResultDto> {
  const loaded = await loadHabit(tx, ownerId, habit, settings, now);
  const revisions = row.editedAt || row.deletedAt ? await listRevisions(tx, ownerId, row.id) : undefined;
  return { checkin: toCheckinDto(row, revisions), habit: toHabitDto(loaded.habit, loaded.versions, loaded.ev, { unmask: true }), created };
}

export function checkinsRoutes(db: Database, now: () => Date) {
  const r = new Hono<AppEnv>();

  /** Idempotent create keyed by the client-generated entry id. */
  r.put("/:clientEntryId", async (c) => {
    const ownerId = c.get("ownerId");
    const clientEntryId = uuidParam(c, "clientEntryId");
    const input = await parseJson(c, CheckinCreateSchema);
    const nowAt = now();
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const settings = await ensureSettings(tx, ownerId);
      const ctx = await habitContext(tx, ownerId, input.habitId, settings, nowAt, input.localDate);
      const measureIsBoolean = ctx.rule.kind === "build" && ctx.rule.measure.type === "boolean";
      const value = validateEntry(ctx.habit.kind, input.entryType, input.value ?? null, measureIsBoolean);
      const created = await createCheckin(tx, ownerId, {
        habitId: input.habitId,
        clientEntryId,
        entryType: input.entryType,
        localDate: input.localDate,
        value,
        note: input.note ?? null,
        nextAction: input.nextAction ?? null,
        isLate: isLateEntry(ctx.rule, input.localDate, nowAt, settings),
        recordedAt: nowAt,
      });
      // A retry with the same client id must return the original entry even if the habit differs.
      const habit = created.row.habitId === ctx.habit.id ? ctx.habit : (await getHabit(tx, ownerId, created.row.habitId))!;
      return resultFor(tx, ownerId, habit, settings, nowAt, created.row, created.kind === "created");
    });
    return c.json(result, result.created ? 201 : 200);
  });

  /** Correction: keeps the previous values as a revision, recomputes lateness, marks the entry as edited. */
  r.post("/:id/correction", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const patch = await parseJson(c, CheckinCorrectionSchema);
    const nowAt = now();
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await getCheckin(tx, ownerId, id);
      if (!row || row.deletedAt) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const localDate = patch.localDate ?? row.localDate;
      const ctx = await habitContext(tx, ownerId, row.habitId, settings, nowAt, localDate);
      const entryType = patch.entryType ?? row.entryType;
      const measureIsBoolean = ctx.rule.kind === "build" && ctx.rule.measure.type === "boolean";
      const value = validateEntry(ctx.habit.kind, entryType, patch.value !== undefined ? patch.value : row.value, measureIsBoolean);
      const updated = await correctCheckin(
        tx,
        ownerId,
        row,
        {
          entryType,
          localDate,
          value,
          ...(patch.note !== undefined ? { note: patch.note } : {}),
          ...(patch.nextAction !== undefined ? { nextAction: patch.nextAction } : {}),
          isLate: isLateEntry(ctx.rule, localDate, row.recordedAt, settings),
        },
        patch.reason ?? null,
      );
      return resultFor(tx, ownerId, ctx.habit, settings, nowAt, updated, false);
    });
    return c.json(result);
  });

  /** Reflection: the one question after a lapse (or any note) – completes the entry within 24 h, no revision. */
  r.post("/:id/reflection", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const patch = await parseJson(c, CheckinReflectionSchema);
    const nowAt = now();
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await getCheckin(tx, ownerId, id);
      if (!row || row.deletedAt) throw new ApiHttpError(404, "not_found", "Not found");
      if (nowAt.getTime() - row.recordedAt.getTime() > 24 * 3600 * 1000) {
        throw new ApiHttpError(400, "validation", "Reflections complete a recent check-in; use a correction for older entries");
      }
      const habit = await getHabit(tx, ownerId, row.habitId);
      if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const updated = await reflectCheckin(tx, ownerId, row, patch);
      return resultFor(tx, ownerId, habit, settings, nowAt, updated, false);
    });
    return c.json(result);
  });

  r.delete("/:id", async (c) => {
    const ownerId = c.get("ownerId");
    const id = uuidParam(c, "id");
    const body = c.req.header("content-type")?.includes("application/json") ? await parseJson(c, CheckinDeleteSchema) : {};
    const nowAt = now();
    const result = await withOwnerTx(db, ownerId, async (tx) => {
      const row = await getCheckin(tx, ownerId, id);
      if (!row) throw new ApiHttpError(404, "not_found", "Not found");
      const habit = await getHabit(tx, ownerId, row.habitId);
      if (!habit) throw new ApiHttpError(404, "not_found", "Not found");
      const settings = await ensureSettings(tx, ownerId);
      const deleted = await deleteCheckin(tx, ownerId, row, body.reason ?? null);
      return resultFor(tx, ownerId, habit, settings, nowAt, deleted, false);
    });
    return c.json(result);
  });

  return r;
}
