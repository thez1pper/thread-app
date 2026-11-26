import type { ExportDocument } from "@thread/core";
import { withOwnerTx, type Database } from "@thread/db";
import { Hono } from "hono";
import type { AppEnv } from "../auth/middleware.js";
import { toNoteConflictDto, toNoteDto, toSettingsDto } from "../lib/serialize.js";
import { listAllCheckins, listAllRevisions } from "../repos/checkins.js";
import { listHabits, listRuleVersionsForHabits } from "../repos/habits.js";
import { listConflicts, listNotes } from "../repos/notes.js";
import { listAllBlocks, listDayPlans, listProjects, listTasks } from "../repos/planner.js";
import { listAllPauses } from "../repos/pauses.js";
import { listAllResets } from "../repos/resets.js";
import { listReviews } from "../repos/reviews.js";
import { ensureSettings } from "../repos/settings.js";
import { listAllUrges } from "../repos/urges.js";
import { toCheckinDto, toPauseDto, toResetDto, toRevisionDto, toRuleVersionDto, toUrgeDto } from "../services/habits.js";
import { toDayPlanDto, toProjectDto, toTaskDto } from "../services/planner.js";

export function exportRoutes(db: Database) {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const data = await withOwnerTx(db, ownerId, async (tx) => {
      const [settings, notes, conflicts, habits, checkins, revisions, urges, resets, pauses, projects, tasks, blocks, dayPlans, reviews] = await Promise.all([
        ensureSettings(tx, ownerId),
        listNotes(tx, ownerId, { includeDeleted: true }),
        listConflicts(tx, ownerId),
        listHabits(tx, ownerId, { includeArchived: true }),
        listAllCheckins(tx, ownerId),
        listAllRevisions(tx, ownerId),
        listAllUrges(tx, ownerId),
        listAllResets(tx, ownerId),
        listAllPauses(tx, ownerId),
        listProjects(tx, ownerId, { includeArchived: true }),
        listTasks(tx, ownerId, { includeDeleted: true }),
        listAllBlocks(tx, ownerId),
        listDayPlans(tx, ownerId),
        listReviews(tx, ownerId),
      ]);
      const versions = await listRuleVersionsForHabits(
        tx,
        ownerId,
        habits.map((h) => h.id),
      );
      return { settings, notes, conflicts, habits, versions, checkins, revisions, urges, resets, pauses, projects, tasks, blocks, dayPlans, reviews };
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
        sourceNoteId: h.sourceNoteId,
        linkedTaskId: h.linkedTaskId,
        createdAt: h.createdAt.toISOString(),
        updatedAt: h.updatedAt.toISOString(),
        archivedAt: h.archivedAt?.toISOString() ?? null,
      })),
      habitRuleVersions: [...data.versions.entries()].flatMap(([habitId, list]) => list.map((v) => ({ habitId, ...toRuleVersionDto(v) }))),
      checkins: data.checkins.map((ck) => ({ ...toCheckinDto(ck) })),
      checkinRevisions: data.revisions.map((rev) => ({ checkinId: rev.checkinId, ...toRevisionDto(rev) })),
      urgeLogs: data.urges.map((u) => ({ ...toUrgeDto(u) })),
      resetSessions: data.resets.map((s) => ({ ...toResetDto(s) })),
      projects: data.projects.map((p) => ({ ...toProjectDto(p) })),
      tasks: data.tasks.map((t) => ({ ...toTaskDto(t) })),
      planBlocks: data.blocks.map((b) => ({
        id: b.id,
        localDate: b.localDate,
        startMinute: b.startMinute,
        durationMin: b.durationMin,
        title: b.title,
        taskId: b.taskId,
        habitId: b.habitId,
        note: b.note,
        status: b.status,
        startedAt: b.startedAt?.toISOString() ?? null,
        completedAt: b.completedAt?.toISOString() ?? null,
        createdAt: b.createdAt.toISOString(),
        updatedAt: b.updatedAt.toISOString(),
        deletedAt: b.deletedAt?.toISOString() ?? null,
      })),
      dayPlans: data.dayPlans.map((d) => ({ ...toDayPlanDto(d, null) })),
      habitPauses: data.pauses.map((p) => ({ ...toPauseDto(p), updatedAt: p.updatedAt.toISOString() })),
      reviews: data.reviews.map((rv) => ({
        weekStart: rv.weekStart,
        obstacle: rv.obstacle,
        change: rv.change,
        changeKind: rv.changeKind,
        changeRefId: rv.changeRefId,
        completedAt: rv.completedAt?.toISOString() ?? null,
        createdAt: rv.createdAt.toISOString(),
        updatedAt: rv.updatedAt.toISOString(),
      })),
    };
    c.header("Content-Disposition", `attachment; filename="thread-export-${body.exportedAt.slice(0, 10)}.json"`);
    return c.json(body);
  });
  return r;
}
