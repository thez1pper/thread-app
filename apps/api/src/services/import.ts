// Applies a validated backup document inside the caller's owner transaction. Any error rolls back
// everything (the transaction is the unit of atomicity).
import { documentCounts, documentProblems, type ImportDocument, type ImportSummary } from "@thread/core";
import { schema, type Tx } from "@thread/db";
import { eq, inArray, sql } from "drizzle-orm";
import { ApiHttpError } from "../lib/errors.js";
import { deleteAllHabits } from "../repos/habits.js";
import { deleteAllNotes } from "../repos/notes.js";
import { deleteAllPlanner } from "../repos/planner.js";
import { deleteAllPush } from "../repos/push.js";
import { deleteAllReviews } from "../repos/reviews.js";
import { deleteSettings } from "../repos/settings.js";

const d = (iso: string | null | undefined): Date | null => (iso ? new Date(iso) : null);

async function existingIds(tx: Tx, ownerId: string): Promise<{ notes: Set<string>; habits: Set<string>; tasks: Set<string>; projects: Set<string>; checkins: Set<string> }> {
  const [n, h, t, p, c] = await Promise.all([
    tx.select({ id: schema.notes.id }).from(schema.notes).where(eq(schema.notes.ownerId, ownerId)),
    tx.select({ id: schema.habits.id }).from(schema.habits).where(eq(schema.habits.ownerId, ownerId)),
    tx.select({ id: schema.tasks.id }).from(schema.tasks).where(eq(schema.tasks.ownerId, ownerId)),
    tx.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.ownerId, ownerId)),
    tx.select({ id: schema.checkins.id }).from(schema.checkins).where(eq(schema.checkins.ownerId, ownerId)),
  ]);
  const ids = (rows: { id: string }[]) => new Set(rows.map((r) => r.id));
  return { notes: ids(n), habits: ids(h), tasks: ids(t), projects: ids(p), checkins: ids(c) };
}

export async function validateImport(tx: Tx, ownerId: string, doc: ImportDocument, mode: "merge" | "replace"): Promise<string[]> {
  const empty = { notes: new Set<string>(), habits: new Set<string>(), tasks: new Set<string>(), projects: new Set<string>(), checkins: new Set<string>() };
  return documentProblems(doc, mode === "merge" ? await existingIds(tx, ownerId) : empty);
}

/** Inserts in dependency order; cross links that form cycles are set in a second pass. */
export async function applyImport(tx: Tx, ownerId: string, doc: ImportDocument, mode: "merge" | "replace"): Promise<ImportSummary> {
  const problems = await validateImport(tx, ownerId, doc, mode);
  if (problems.length > 0) throw new ApiHttpError(400, "validation", `Import rejected: ${problems.slice(0, 5).join("; ")}${problems.length > 5 ? ` (+${problems.length - 5} more)` : ""}`);

  if (mode === "replace") {
    await deleteAllPlanner(tx, ownerId);
    await deleteAllReviews(tx, ownerId);
    await deleteAllNotes(tx, ownerId);
    await deleteAllHabits(tx, ownerId);
    // Device subscriptions and the reminder time are not part of a backup; a replace clears them too.
    await deleteAllPush(tx, ownerId);
    await deleteSettings(tx, ownerId);
  }

  if (doc.settings) {
    const s = doc.settings;
    await tx
      .insert(schema.settings)
      .values({ ownerId, timezone: s.timezone, weekStart: s.weekStart, showPrivateNames: s.showPrivateNames, onboardingDoneAt: d(s.onboardingDoneAt), dayStartMinute: s.dayStartMinute })
      .onConflictDoUpdate({
        target: schema.settings.ownerId,
        set: {
          timezone: s.timezone,
          weekStart: s.weekStart,
          showPrivateNames: s.showPrivateNames,
          onboardingDoneAt: d(s.onboardingDoneAt),
          dayStartMinute: s.dayStartMinute,
          revision: sql`${schema.settings.revision} + 1`,
          updatedAt: sql`now()`,
        },
      });
  }

  for (const p of doc.projects) {
    const values = { ownerId, name: p.name, sortOrder: p.sortOrder, createdAt: new Date(p.createdAt), archivedAt: d(p.archivedAt), updatedAt: sql`now()` };
    await tx
      .insert(schema.projects)
      .values({ id: p.id, ...values })
      .onConflictDoUpdate({ target: schema.projects.id, set: values });
  }

  // Notes first without habit links (habits may not exist yet), habits without task links.
  for (const n of doc.notes) {
    const values = { ownerId, body: n.body, revision: n.revision, createdAt: new Date(n.createdAt), updatedAt: new Date(n.updatedAt), deletedAt: d(n.deletedAt), dayDate: n.deletedAt ? null : n.dayDate };
    await tx
      .insert(schema.notes)
      .values({ id: n.id, ...values })
      .onConflictDoUpdate({ target: schema.notes.id, set: values });
  }
  for (const h of doc.habits) {
    const values = {
      ownerId,
      kind: h.kind,
      name: h.name,
      isPrivate: h.isPrivate,
      displayLabel: h.displayLabel,
      sortOrder: h.sortOrder,
      reason: h.reason,
      alternatives: h.alternatives,
      sourceNoteId: h.sourceNoteId,
      createdAt: new Date(h.createdAt),
      updatedAt: h.updatedAt ? new Date(h.updatedAt) : sql`now()`,
      archivedAt: d(h.archivedAt),
    };
    await tx
      .insert(schema.habits)
      .values({ id: h.id, ...values })
      .onConflictDoUpdate({ target: schema.habits.id, set: values });
  }
  for (const v of doc.habitRuleVersions) {
    const values = { ownerId, habitId: v.habitId, version: v.version, effectiveFrom: v.effectiveFrom, rule: v.rule, createdAt: new Date(v.createdAt) };
    await tx
      .insert(schema.habitRuleVersions)
      .values({ id: v.id, ...values })
      .onConflictDoUpdate({ target: schema.habitRuleVersions.id, set: values });
  }
  for (const t of doc.tasks) {
    const values = {
      ownerId,
      projectId: t.projectId,
      title: t.title,
      notes: t.notes,
      status: t.status,
      dueDate: t.dueDate,
      sortOrder: t.sortOrder,
      habitId: t.habitId,
      noteId: t.noteId,
      createdAt: new Date(t.createdAt),
      updatedAt: t.updatedAt ? new Date(t.updatedAt) : sql`now()`,
      completedAt: d(t.completedAt),
      deletedAt: d(t.deletedAt),
    };
    await tx
      .insert(schema.tasks)
      .values({ id: t.id, ...values })
      .onConflictDoUpdate({ target: schema.tasks.id, set: values });
  }
  // Second pass: cyclic links.
  for (const n of doc.notes) if (n.habitId) await tx.update(schema.notes).set({ habitId: n.habitId }).where(eq(schema.notes.id, n.id));
  for (const h of doc.habits) if (h.linkedTaskId) await tx.update(schema.habits).set({ linkedTaskId: h.linkedTaskId }).where(eq(schema.habits.id, h.id));

  for (const c of doc.checkins) {
    const values = {
      ownerId,
      habitId: c.habitId,
      clientEntryId: c.clientEntryId,
      entryType: c.entryType,
      localDate: c.localDate,
      value: c.value,
      note: c.note,
      nextAction: c.nextAction,
      recordedAt: new Date(c.recordedAt),
      isLate: c.isLate,
      editedAt: d(c.editedAt),
      deletedAt: d(c.deletedAt),
      updatedAt: sql`now()`,
    };
    await tx
      .insert(schema.checkins)
      .values({ id: c.id, ...values })
      .onConflictDoUpdate({ target: schema.checkins.id, set: values });
  }
  for (const r of doc.checkinRevisions) {
    const values = { ownerId, checkinId: r.checkinId, entryType: r.entryType, localDate: r.localDate, value: r.value, note: r.note, nextAction: r.nextAction, replacedAt: new Date(r.replacedAt), reason: r.reason };
    await tx
      .insert(schema.checkinRevisions)
      .values({ id: r.id, ...values })
      .onConflictDoUpdate({ target: schema.checkinRevisions.id, set: values });
  }
  for (const u of doc.urgeLogs) {
    const values = { ownerId, habitId: u.habitId, clientEntryId: u.clientEntryId, localDate: u.localDate, loggedAt: new Date(u.loggedAt), note: u.note, viaReset: u.viaReset, deletedAt: d(u.deletedAt) };
    await tx
      .insert(schema.urgeLogs)
      .values({ id: u.id, ...values })
      .onConflictDoUpdate({ target: schema.urgeLogs.id, set: values });
  }
  for (const s of doc.resetSessions) {
    const values = { ownerId, habitId: s.habitId, localDate: s.localDate, startedAt: new Date(s.startedAt), chosenAction: s.chosenAction, endedAt: d(s.endedAt), outcome: s.outcome };
    await tx
      .insert(schema.resetSessions)
      .values({ id: s.id, ...values })
      .onConflictDoUpdate({ target: schema.resetSessions.id, set: values });
  }
  for (const p of doc.habitPauses) {
    const values = { ownerId, habitId: p.habitId, fromDate: p.from, toDate: p.to, reason: p.reason, createdAt: new Date(p.createdAt), updatedAt: p.updatedAt ? new Date(p.updatedAt) : sql`now()` };
    await tx
      .insert(schema.habitPauses)
      .values({ id: p.id, ...values })
      .onConflictDoUpdate({ target: schema.habitPauses.id, set: values });
  }
  for (const b of doc.planBlocks) {
    const values = {
      ownerId,
      localDate: b.localDate,
      startMinute: b.startMinute,
      durationMin: b.durationMin,
      title: b.title,
      taskId: b.taskId,
      habitId: b.habitId,
      note: b.note,
      status: b.status,
      startedAt: d(b.startedAt),
      completedAt: d(b.completedAt),
      createdAt: new Date(b.createdAt),
      updatedAt: b.updatedAt ? new Date(b.updatedAt) : sql`now()`,
      deletedAt: d(b.deletedAt),
    };
    await tx
      .insert(schema.planBlocks)
      .values({ id: b.id, ...values })
      .onConflictDoUpdate({ target: schema.planBlocks.id, set: values });
  }
  for (const p of doc.dayPlans) {
    const values = { mainTaskId: p.mainTaskId, mainText: p.mainText, completedAt: d(p.completedAt), closedAt: d(p.closedAt ?? null), hardHabitId: p.hardHabitId ?? null, updatedAt: p.updatedAt ? new Date(p.updatedAt) : sql`now()` };
    await tx
      .insert(schema.dayPlans)
      .values({ ownerId, localDate: p.localDate, ...values })
      .onConflictDoUpdate({ target: [schema.dayPlans.ownerId, schema.dayPlans.localDate], set: values });
  }
  for (const r of doc.reviews) {
    const values = { obstacle: r.obstacle, change: r.change, changeKind: r.changeKind, changeRefId: r.changeRefId, completedAt: d(r.completedAt), updatedAt: r.updatedAt ? new Date(r.updatedAt) : sql`now()` };
    await tx
      .insert(schema.reviews)
      .values({ ownerId, weekStart: r.weekStart, ...values, ...(r.createdAt ? { createdAt: new Date(r.createdAt) } : {}) })
      .onConflictDoUpdate({ target: [schema.reviews.ownerId, schema.reviews.weekStart], set: values });
  }
  for (const c of doc.noteConflicts) {
    const values = { ownerId, noteId: c.noteId, baseRevision: c.baseRevision, body: c.body, createdAt: new Date(c.createdAt), resolvedAt: d(c.resolvedAt) };
    await tx
      .insert(schema.noteConflicts)
      .values({ id: c.id, ...values })
      .onConflictDoUpdate({ target: schema.noteConflicts.id, set: values });
  }

  // Sanity: everything we wrote must be ours (RLS WITH CHECK guarantees it; this makes the invariant explicit).
  const ids = doc.habits.map((h) => h.id);
  if (ids.length > 0) {
    const mine = await tx.select({ id: schema.habits.id }).from(schema.habits).where(inArray(schema.habits.id, ids));
    if (mine.length !== ids.length) throw new ApiHttpError(400, "validation", "Import rejected: some ids are not available");
  }

  // Other devices learn about the import through the change feed: a settings bump is the signal.
  await tx.insert(schema.settings).values({ ownerId }).onConflictDoNothing();
  await tx.update(schema.settings).set({ revision: sql`${schema.settings.revision} + 1`, updatedAt: sql`now()` }).where(eq(schema.settings.ownerId, ownerId));

  return { mode, dryRun: false, counts: documentCounts(doc), problems: [] };
}
