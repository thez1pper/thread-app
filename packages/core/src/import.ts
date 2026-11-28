// Backup import: a strict description of the export document. Validation happens before anything
// reaches live records; the API applies a valid document atomically.
import { z } from "zod";
import { LocalDateSchema } from "./api.js";
import { EntryTypeSchema } from "./entries.js";
import { HabitKindSchema, HabitRuleSchema } from "./rules.js";
import { IsoTimestampSchema, TimeZoneSchema, UuidSchema, WeekStartSchema } from "./schemas.js";

const Iso = IsoTimestampSchema;
const IsoNullable = Iso.nullable().optional().transform((v) => v ?? null);
const Str = (max: number) => z.string().max(max);
const StrNullable = (max: number) => z.string().max(max).nullable().optional().transform((v) => v ?? null);
const UuidNullable = UuidSchema.nullable().optional().transform((v) => v ?? null);

export const ImportSettingsSchema = z.object({
  timezone: TimeZoneSchema.default("Europe/Berlin"),
  weekStart: WeekStartSchema.default(1),
  showPrivateNames: z.boolean().default(false),
  onboardingDoneAt: IsoNullable,
  dayStartMinute: z.number().int().min(0).max(359).default(0),
});

export const ImportNoteSchema = z.object({
  id: UuidSchema,
  body: z.string().max(200_000),
  revision: z.number().int().positive().default(1),
  createdAt: Iso,
  updatedAt: Iso,
  deletedAt: IsoNullable,
  habitId: UuidNullable,
  dayDate: LocalDateSchema.nullable().optional().transform((v) => v ?? null),
});

export const ImportNoteConflictSchema = z.object({
  id: UuidSchema,
  noteId: UuidSchema,
  baseRevision: z.number().int().positive(),
  body: z.string().max(200_000),
  createdAt: Iso,
  resolvedAt: IsoNullable,
});

export const ImportHabitSchema = z.object({
  id: UuidSchema,
  kind: HabitKindSchema,
  name: Str(120).min(1),
  isPrivate: z.boolean().default(false),
  displayLabel: StrNullable(40),
  sortOrder: z.number().int().default(0),
  reason: StrNullable(300),
  alternatives: z.array(z.string().max(120)).max(3).default([]),
  sourceNoteId: UuidNullable,
  linkedTaskId: UuidNullable,
  createdAt: Iso,
  updatedAt: Iso.optional(),
  archivedAt: IsoNullable,
});

export const ImportRuleVersionSchema = z.object({
  id: UuidSchema,
  habitId: UuidSchema,
  version: z.number().int().positive(),
  effectiveFrom: LocalDateSchema,
  rule: HabitRuleSchema,
  createdAt: Iso,
});

export const ImportCheckinSchema = z.object({
  id: UuidSchema,
  habitId: UuidSchema,
  clientEntryId: UuidSchema,
  entryType: EntryTypeSchema,
  localDate: LocalDateSchema,
  value: z.number().min(0).nullable().optional().transform((v) => v ?? null),
  note: StrNullable(2000),
  nextAction: StrNullable(300),
  recordedAt: Iso,
  isLate: z.boolean().default(false),
  editedAt: IsoNullable,
  deletedAt: IsoNullable,
});

export const ImportRevisionSchema = z.object({
  id: UuidSchema,
  checkinId: UuidSchema,
  entryType: EntryTypeSchema,
  localDate: LocalDateSchema,
  value: z.number().min(0).nullable().optional().transform((v) => v ?? null),
  note: StrNullable(2000),
  nextAction: StrNullable(300),
  replacedAt: Iso,
  reason: StrNullable(300),
});

export const ImportUrgeSchema = z.object({
  id: UuidSchema,
  habitId: UuidSchema,
  clientEntryId: UuidSchema,
  localDate: LocalDateSchema,
  loggedAt: Iso,
  note: StrNullable(300),
  viaReset: z.boolean().default(false),
  deletedAt: IsoNullable,
});

export const ImportResetSchema = z.object({
  id: UuidSchema,
  habitId: UuidSchema,
  localDate: LocalDateSchema,
  startedAt: Iso,
  chosenAction: StrNullable(120),
  endedAt: IsoNullable,
  outcome: z.enum(["urge_passed", "lapse", "dismissed"]).nullable().optional().transform((v) => v ?? null),
});

export const ImportPauseSchema = z.object({
  id: UuidSchema,
  habitId: UuidSchema,
  from: LocalDateSchema,
  to: LocalDateSchema,
  reason: StrNullable(200),
  createdAt: Iso,
  updatedAt: Iso.optional(),
});

export const ImportProjectSchema = z.object({
  id: UuidSchema,
  name: Str(120).min(1),
  sortOrder: z.number().int().default(0),
  createdAt: Iso,
  archivedAt: IsoNullable,
});

export const ImportTaskSchema = z.object({
  id: UuidSchema,
  projectId: UuidNullable,
  title: Str(200).min(1),
  notes: StrNullable(2000),
  status: z.enum(["open", "done", "dropped"]).default("open"),
  dueDate: LocalDateSchema.nullable().optional().transform((v) => v ?? null),
  sortOrder: z.number().int().default(0),
  habitId: UuidNullable,
  noteId: UuidNullable,
  createdAt: Iso,
  updatedAt: Iso.optional(),
  completedAt: IsoNullable,
  deletedAt: IsoNullable,
});

export const ImportBlockSchema = z.object({
  id: UuidSchema,
  localDate: LocalDateSchema,
  startMinute: z.number().int().min(0).max(1439),
  durationMin: z.number().int().min(5).max(720),
  title: Str(120).min(1),
  taskId: UuidNullable,
  habitId: UuidNullable,
  note: StrNullable(1000),
  status: z.enum(["planned", "started", "done", "skipped"]).default("planned"),
  startedAt: IsoNullable,
  completedAt: IsoNullable,
  createdAt: Iso,
  updatedAt: Iso.optional(),
  deletedAt: IsoNullable,
});

export const ImportDayPlanSchema = z.object({
  localDate: LocalDateSchema,
  mainTaskId: UuidNullable,
  mainText: StrNullable(200),
  completedAt: IsoNullable,
  // Added with migration 0022; older backups simply lack them.
  closedAt: IsoNullable.optional(),
  hardHabitId: UuidNullable.optional(),
  updatedAt: Iso.optional(),
});

export const ImportReviewSchema = z.object({
  weekStart: LocalDateSchema,
  obstacle: StrNullable(1000),
  change: StrNullable(500),
  changeKind: z.enum(["rule", "block", "task", "note", "none"]).nullable().optional().transform((v) => v ?? null),
  changeRefId: UuidNullable,
  completedAt: IsoNullable,
  createdAt: Iso.optional(),
  updatedAt: Iso.optional(),
});

export const ImportDocumentSchema = z.object({
  schemaVersion: z.union([z.literal(1), z.literal(2)]),
  exportedAt: Iso.optional(),
  settings: ImportSettingsSchema.optional(),
  notes: z.array(ImportNoteSchema).default([]),
  noteConflicts: z.array(ImportNoteConflictSchema).default([]),
  habits: z.array(ImportHabitSchema).default([]),
  habitRuleVersions: z.array(ImportRuleVersionSchema).default([]),
  checkins: z.array(ImportCheckinSchema).default([]),
  checkinRevisions: z.array(ImportRevisionSchema).default([]),
  urgeLogs: z.array(ImportUrgeSchema).default([]),
  resetSessions: z.array(ImportResetSchema).default([]),
  habitPauses: z.array(ImportPauseSchema).default([]),
  projects: z.array(ImportProjectSchema).default([]),
  tasks: z.array(ImportTaskSchema).default([]),
  planBlocks: z.array(ImportBlockSchema).default([]),
  dayPlans: z.array(ImportDayPlanSchema).default([]),
  reviews: z.array(ImportReviewSchema).default([]),
});
export type ImportDocument = z.infer<typeof ImportDocumentSchema>;

export const ImportRequestSchema = z.object({
  /** merge: upsert by id; replace: delete everything first, then insert. */
  mode: z.enum(["merge", "replace"]).default("merge"),
  dryRun: z.boolean().default(false),
  document: ImportDocumentSchema,
});
export type ImportRequest = z.infer<typeof ImportRequestSchema>;

export interface ImportSummary {
  mode: "merge" | "replace";
  dryRun: boolean;
  counts: Record<string, number>;
  problems: string[];
}

/** Internal consistency of a document: every reference points at a row in the same document (or will be checked against existing rows by the server in merge mode). */
export function documentCounts(doc: ImportDocument): Record<string, number> {
  return {
    notes: doc.notes.length,
    noteConflicts: doc.noteConflicts.length,
    habits: doc.habits.length,
    habitRuleVersions: doc.habitRuleVersions.length,
    checkins: doc.checkins.length,
    checkinRevisions: doc.checkinRevisions.length,
    urgeLogs: doc.urgeLogs.length,
    resetSessions: doc.resetSessions.length,
    habitPauses: doc.habitPauses.length,
    projects: doc.projects.length,
    tasks: doc.tasks.length,
    planBlocks: doc.planBlocks.length,
    dayPlans: doc.dayPlans.length,
    reviews: doc.reviews.length,
  };
}

export function documentProblems(doc: ImportDocument, existing: { notes: Set<string>; habits: Set<string>; tasks: Set<string>; projects: Set<string>; checkins: Set<string> }): string[] {
  const problems: string[] = [];
  const notes = new Set([...existing.notes, ...doc.notes.map((n) => n.id)]);
  const habits = new Set([...existing.habits, ...doc.habits.map((h) => h.id)]);
  const tasks = new Set([...existing.tasks, ...doc.tasks.map((t) => t.id)]);
  const projects = new Set([...existing.projects, ...doc.projects.map((p) => p.id)]);
  const checkins = new Set([...existing.checkins, ...doc.checkins.map((c) => c.id)]);
  const need = (ok: boolean, what: string) => {
    if (!ok) problems.push(what);
  };
  for (const h of doc.habits) {
    need(!h.sourceNoteId || notes.has(h.sourceNoteId), `habit ${h.id}: unknown sourceNoteId`);
    need(!h.linkedTaskId || tasks.has(h.linkedTaskId), `habit ${h.id}: unknown linkedTaskId`);
  }
  for (const v of doc.habitRuleVersions) need(habits.has(v.habitId), `rule version ${v.id}: unknown habitId`);
  for (const c of doc.checkins) need(habits.has(c.habitId), `check-in ${c.id}: unknown habitId`);
  for (const r of doc.checkinRevisions) need(checkins.has(r.checkinId), `revision ${r.id}: unknown checkinId`);
  for (const u of doc.urgeLogs) need(habits.has(u.habitId), `urge ${u.id}: unknown habitId`);
  for (const s of doc.resetSessions) need(habits.has(s.habitId), `reset ${s.id}: unknown habitId`);
  for (const p of doc.habitPauses) {
    need(habits.has(p.habitId), `pause ${p.id}: unknown habitId`);
    need(p.to >= p.from, `pause ${p.id}: ends before it starts`);
  }
  for (const n of doc.notes) need(!n.habitId || habits.has(n.habitId), `note ${n.id}: unknown habitId`);
  for (const c of doc.noteConflicts) need(notes.has(c.noteId), `note conflict ${c.id}: unknown noteId`);
  for (const t of doc.tasks) {
    need(!t.projectId || projects.has(t.projectId), `task ${t.id}: unknown projectId`);
    need(!t.habitId || habits.has(t.habitId), `task ${t.id}: unknown habitId`);
    need(!t.noteId || notes.has(t.noteId), `task ${t.id}: unknown noteId`);
  }
  for (const b of doc.planBlocks) {
    need(!b.taskId || tasks.has(b.taskId), `block ${b.id}: unknown taskId`);
    need(!b.habitId || habits.has(b.habitId), `block ${b.id}: unknown habitId`);
  }
  for (const d of doc.dayPlans) {
    need(!d.mainTaskId || tasks.has(d.mainTaskId), `day plan ${d.localDate}: unknown mainTaskId`);
    need(!d.hardHabitId || habits.has(d.hardHabitId), `day plan ${d.localDate}: unknown hardHabitId`);
  }
  const habitKinds = new Map(doc.habits.map((h) => [h.id, h.kind]));
  for (const v of doc.habitRuleVersions) {
    const kind = habitKinds.get(v.habitId);
    need(!kind || kind === v.rule.kind, `rule version ${v.id}: rule kind ${v.rule.kind} does not match habit kind ${kind}`);
  }
  return problems;
}
