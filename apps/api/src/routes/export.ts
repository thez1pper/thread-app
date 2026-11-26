import type { ExportDocument } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { toNoteConflictDto, toNoteDto, toSettingsDto } from "../lib/serialize.js";
import { listAllCheckins, listAllRevisions } from "../repos/checkins.js";
import { listHabits, listRuleVersionsForHabits } from "../repos/habits.js";
import { listConflicts, listNotes } from "../repos/notes.js";
import { listAllResets } from "../repos/resets.js";
import { ensureSettings } from "../repos/settings.js";
import { listAllUrges } from "../repos/urges.js";
import { toCheckinDto, toResetDto, toRevisionDto, toRuleVersionDto, toUrgeDto } from "../services/habits.js";

export function exportRoutes(db: Database) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const data = await withOwnerTx(db, ownerId, async (tx) => {
      const [settings, notes, conflicts, habits, checkins, revisions, urges, resets] = await Promise.all([
        ensureSettings(tx, ownerId),
        listNotes(tx, ownerId, { includeDeleted: true }),
        listConflicts(tx, ownerId),
        listHabits(tx, ownerId, { includeArchived: true }),
        listAllCheckins(tx, ownerId),
        listAllRevisions(tx, ownerId),
        listAllUrges(tx, ownerId),
        listAllResets(tx, ownerId),
      ]);
      const versions = await listRuleVersionsForHabits(
        tx,
        ownerId,
        habits.map((h) => h.id),
      );
      return { settings, notes, conflicts, habits, versions, checkins, revisions, urges, resets };
    });
    const body: ExportDocument = {
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      settings: toSettingsDto(data.settings),
      notes: data.notes.map(toNoteDto),
      noteConflicts: data.conflicts.map(toNoteConflictDto),
      habits: data.habits.map((h) => ({
        id: h.id,
        kind: h.kind,
        name: h.name,
        isPrivate: h.isPrivate,
        displayLabel: h.displayLabel,
        sortOrder: h.sortOrder,
        reason: h.reason,
        alternatives: h.alternatives,
        createdAt: h.createdAt.toISOString(),
        updatedAt: h.updatedAt.toISOString(),
        archivedAt: h.archivedAt?.toISOString() ?? null,
      })),
      habitRuleVersions: [...data.versions.entries()].flatMap(([habitId, list]) => list.map((v) => ({ habitId, ...toRuleVersionDto(v) }))),
      checkins: data.checkins.map((ck) => ({ ...toCheckinDto(ck) })),
      checkinRevisions: data.revisions.map((rev) => ({ checkinId: rev.checkinId, ...toRevisionDto(rev) })),
      urgeLogs: data.urges.map((u) => ({ ...toUrgeDto(u) })),
      resetSessions: data.resets.map((s) => ({ ...toResetDto(s) })),
    };
    c.header("Content-Disposition", `attachment; filename="thread-export-${body.exportedAt.slice(0, 10)}.json"`);
    return c.json(body);
  });
  return r;
}
