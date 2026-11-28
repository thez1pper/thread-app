// Request schemas and response types shared by API and web (phase 2: habits).
import { z } from "zod";
import type { Pattern } from "./patterns.js";
import { isLocalDate, type LocalDate } from "./calendar.js";
import type { Counts, PeriodResult, Streaks } from "./engine.js";
import { EntryTypeSchema, type EntryType } from "./entries.js";
import { HabitRuleSchema, type HabitKind, type HabitRule } from "./rules.js";
import { IsoTimestampSchema, NoteConflictSchema, NoteSchema, SettingsSchema, UuidSchema } from "./schemas.js";

export const LocalDateSchema = z.string().refine(isLocalDate, { message: "Expected a calendar date (YYYY-MM-DD)" });

const DisplayLabel = z.string().trim().min(1).max(40);
const Reason = z.string().trim().max(300);
const Alternatives = z.array(z.string().trim().min(1).max(120)).max(3);

export const HabitCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  rule: HabitRuleSchema,
  isPrivate: z.boolean().default(false),
  displayLabel: DisplayLabel.optional(),
  /** Why this matters to me – shown in the reset flow. */
  reason: Reason.optional(),
  /** Up to three pre-chosen alternative actions for the reset flow. */
  alternatives: Alternatives.optional(),
  /** The note this habit grew out of; the note is linked back to the habit. */
  sourceNoteId: UuidSchema.optional(),
  /** Task opened by "work on my linked task for five minutes". */
  linkedTaskId: UuidSchema.optional(),
  /** First day the rule applies (default: today; never in the past, at most 60 days ahead). */
  effectiveFrom: LocalDateSchema.optional(),
});
export type HabitCreate = z.infer<typeof HabitCreateSchema>;

export const HabitUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    sortOrder: z.number().int().min(-1_000_000).max(1_000_000).optional(),
    archived: z.boolean().optional(),
    isPrivate: z.boolean().optional(),
    displayLabel: DisplayLabel.nullable().optional(),
    reason: Reason.nullable().optional(),
    alternatives: Alternatives.optional(),
    sourceNoteId: UuidSchema.nullable().optional(),
    linkedTaskId: UuidSchema.nullable().optional(),
  })
  .refine((o) => Object.values(o).some((v) => v !== undefined), { message: "Nothing to update" });
export type HabitUpdate = z.infer<typeof HabitUpdateSchema>;

// ---- Pauses (QA round 4) --------------------------------------------------------

export const PauseCreateSchema = z
  .object({
    from: LocalDateSchema,
    to: LocalDateSchema,
    reason: z.string().trim().max(200).nullable().optional(),
  })
  .refine((o) => o.to >= o.from, { message: "The pause must end on or after the day it starts" });
export type PauseCreate = z.infer<typeof PauseCreateSchema>;

export const PauseUpdateSchema = z.object({ to: LocalDateSchema });
export type PauseUpdate = z.infer<typeof PauseUpdateSchema>;

export interface PauseDto {
  id: string;
  habitId: string;
  from: LocalDate;
  to: LocalDate;
  reason: string | null;
  createdAt: string;
}

// ---- Reminders / Web Push (QA round 13) ------------------------------------------

/** A browser PushSubscription as sent by the client; the label names the device for the owner. */
export const PushSubscribeSchema = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  label: z.string().trim().max(80).nullable().optional(),
});
export type PushSubscribe = z.infer<typeof PushSubscribeSchema>;

/** Daily reminder time as a minute of the clock day (null switches reminders off). */
export const ReminderSetSchema = z.object({ minute: z.number().int().min(0).max(1439).nullable() });
export type ReminderSet = z.infer<typeof ReminderSetSchema>;

export interface PushSubscriptionDto {
  id: string;
  label: string | null;
  /** Host of the push service endpoint (e.g. fcm.googleapis.com) – enough to recognise it, not the full URL. */
  endpointHost: string;
  createdAt: string;
  lastSentAt: string | null;
  failures: number;
}

export interface PushStatusDto {
  /** VAPID keys present on the server; without them nothing can be sent. */
  configured: boolean;
  publicKey: string | null;
  reminder: { minute: number } | null;
  subscriptions: PushSubscriptionDto[];
}

// ---- Planner (phase 4) --------------------------------------------------------

const nonEmpty = (o: Record<string, unknown>) => Object.values(o).some((v) => v !== undefined);

export const ProjectCreateSchema = z.object({ name: z.string().trim().min(1).max(120) });
export const ProjectUpdateSchema = z
  .object({ name: z.string().trim().min(1).max(120).optional(), sortOrder: z.number().int().min(-1_000_000).max(1_000_000).optional(), archived: z.boolean().optional() })
  .refine(nonEmpty, { message: "Nothing to update" });
export type ProjectCreate = z.infer<typeof ProjectCreateSchema>;
export type ProjectUpdate = z.infer<typeof ProjectUpdateSchema>;

export const TaskStatusSchema = z.enum(["open", "done", "dropped"]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

const taskFields = {
  title: z.string().trim().min(1).max(200),
  notes: z.string().trim().max(2000).nullable(),
  projectId: UuidSchema.nullable(),
  dueDate: LocalDateSchema.nullable(),
  habitId: UuidSchema.nullable(),
  noteId: UuidSchema.nullable(),
  sortOrder: z.number().int().min(-1_000_000).max(1_000_000),
};
export const TaskCreateSchema = z.object({
  title: taskFields.title,
  notes: taskFields.notes.optional(),
  projectId: taskFields.projectId.optional(),
  dueDate: taskFields.dueDate.optional(),
  habitId: taskFields.habitId.optional(),
  noteId: taskFields.noteId.optional(),
  sortOrder: taskFields.sortOrder.optional(),
});
export const TaskUpdateSchema = z
  .object({
    title: taskFields.title.optional(),
    notes: taskFields.notes.optional(),
    projectId: taskFields.projectId.optional(),
    dueDate: taskFields.dueDate.optional(),
    habitId: taskFields.habitId.optional(),
    noteId: taskFields.noteId.optional(),
    sortOrder: taskFields.sortOrder.optional(),
    status: TaskStatusSchema.optional(),
  })
  .refine(nonEmpty, { message: "Nothing to update" });
export type TaskCreate = z.infer<typeof TaskCreateSchema>;
export type TaskUpdate = z.infer<typeof TaskUpdateSchema>;

export const BlockStatusSchema = z.enum(["planned", "started", "done", "skipped"]);

const blockFields = {
  localDate: LocalDateSchema,
  startMinute: z.number().int().min(0).max(1439),
  durationMin: z.number().int().min(5).max(720),
  title: z.string().trim().min(1).max(120),
  taskId: UuidSchema.nullable(),
  habitId: UuidSchema.nullable(),
  note: z.string().trim().max(1000).nullable(),
};
export const BlockCreateSchema = z.object({
  localDate: blockFields.localDate,
  startMinute: blockFields.startMinute,
  durationMin: blockFields.durationMin,
  title: blockFields.title,
  taskId: blockFields.taskId.optional(),
  habitId: blockFields.habitId.optional(),
  note: blockFields.note.optional(),
});
export const BlockUpdateSchema = z
  .object({
    localDate: blockFields.localDate.optional(),
    startMinute: blockFields.startMinute.optional(),
    durationMin: blockFields.durationMin.optional(),
    title: blockFields.title.optional(),
    taskId: blockFields.taskId.optional(),
    habitId: blockFields.habitId.optional(),
    note: blockFields.note.optional(),
    status: BlockStatusSchema.optional(),
  })
  .refine(nonEmpty, { message: "Nothing to update" });
export type BlockCreate = z.infer<typeof BlockCreateSchema>;
export type BlockUpdate = z.infer<typeof BlockUpdateSchema>;

/** Copy a day's blocks (except skipped ones) to another day as planned blocks; identical blocks already on the target day are not duplicated. */
export const BlockCopySchema = z.object({ from: LocalDateSchema, to: LocalDateSchema }).refine((o) => o.from !== o.to, { message: "Pick two different days" });
export type BlockCopy = z.infer<typeof BlockCopySchema>;

/** Exactly one Main Commitment per day: a task or a free-text line. */
export const DayPlanMainSchema = z
  .object({ taskId: UuidSchema.optional(), text: z.string().trim().min(1).max(200).optional() })
  .refine((o) => (o.taskId ? 1 : 0) + (o.text ? 1 : 0) === 1, { message: "Choose a task or write a line – exactly one" });
export type DayPlanMain = z.infer<typeof DayPlanMainSchema>;

/** The one rule flagged as hard today (morning pass); null clears it. */
export const DayPlanHardHabitSchema = z.object({ habitId: UuidSchema.nullable() });
export type DayPlanHardHabit = z.infer<typeof DayPlanHardHabitSchema>;

export const NoteConflictResolveSchema = z.object({ action: z.enum(["keep_current", "restore_conflict"]) });
export const NoteMetaUpdateSchema = z
  .object({ habitId: UuidSchema.nullable().optional(), dayDate: LocalDateSchema.nullable().optional() })
  .refine(nonEmpty, { message: "Nothing to update" });

export interface ProjectDto {
  id: string;
  name: string;
  sortOrder: number;
  createdAt: string;
  archivedAt: string | null;
  openTasks: number;
  doneTasks: number;
}

export interface TaskDto {
  id: string;
  projectId: string | null;
  title: string;
  notes: string | null;
  status: TaskStatus;
  dueDate: LocalDate | null;
  sortOrder: number;
  habitId: string | null;
  noteId: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  deletedAt: string | null;
}

export interface BlockHabitRef {
  id: string;
  /** Masked label for private habits. */
  name: string;
  kind: HabitKind;
  masked: boolean;
}

export interface BlockDto {
  id: string;
  localDate: LocalDate;
  startMinute: number;
  durationMin: number;
  title: string;
  taskId: string | null;
  habitId: string | null;
  note: string | null;
  status: z.infer<typeof BlockStatusSchema>;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  task: TaskDto | null;
  habit: BlockHabitRef | null;
}

export interface DayPlanDto {
  localDate: LocalDate;
  mainTaskId: string | null;
  mainText: string | null;
  completedAt: string | null;
  /** "Close the day" was confirmed; open items stay open, nothing is logged by closing. */
  closedAt: string | null;
  /** Habit flagged as hard today, if any. */
  hardHabitId: string | null;
  updatedAt: string;
  mainTask: TaskDto | null;
  /** Convenience: task title or free text. */
  title: string | null;
}

export interface PlanDayDto {
  date: LocalDate;
  today: LocalDate;
  blocks: BlockDto[];
  dayPlan: DayPlanDto | null;
  openTasks: TaskDto[];
  /** Tasks completed on this planning day (planning time zone). Ticking a task must not make it vanish without trace. */
  doneTasks: TaskDto[];
  projects: ProjectDto[];
}

/** One cell of the week overview in Plan. */
export interface PlanWeekDayDto {
  date: LocalDate;
  blocks: { planned: number; done: number; skipped: number };
  main: { title: string; completed: boolean } | null;
  /** Open tasks due on this day. */
  due: number;
}

export interface PlanWeekDto {
  from: LocalDate;
  to: LocalDate;
  today: LocalDate;
  days: PlanWeekDayDto[];
}

export interface SyncDto {
  serverTime: string;
  since: string | null;
  /** Changed record ids per collection since `since` (with a small overlap window). */
  changes: Record<string, string[]>;
}

// ---- Review & stats (phase 5) --------------------------------------------------

export const ChangeKindSchema = z.enum(["rule", "block", "task", "note", "none"]);
export type ChangeKind = z.infer<typeof ChangeKindSchema>;

export const ReviewSaveSchema = z
  .object({
    obstacle: z.string().trim().max(1000).nullable().optional(),
    change: z.string().trim().max(500).nullable().optional(),
    changeKind: ChangeKindSchema.nullable().optional(),
    changeRefId: UuidSchema.nullable().optional(),
    completed: z.boolean().optional(),
  })
  .refine(nonEmpty, { message: "Nothing to save" });
export type ReviewSave = z.infer<typeof ReviewSaveSchema>;

export interface ReviewRecordDto {
  weekStart: LocalDate;
  obstacle: string | null;
  change: string | null;
  changeKind: ChangeKind | null;
  changeRefId: string | null;
  completedAt: string | null;
  updatedAt: string;
}

export interface HabitWeekSummaryDto {
  habit: HabitDto;
  counts: Counts;
  /** "2 of 3 scheduled days met · 1 not logged" */
  sentence: string;
  /** The week's periods (day habits: up to 7; weekly habits: 1). */
  periods: PeriodResult[];
  unit: "day" | "week";
  /** Days of this week covered by a pause – not scheduled, named so the denominator stays honest. */
  pausedDays: number;
}

export interface ReviewDto {
  weekStart: LocalDate;
  weekEnd: LocalDate;
  today: LocalDate;
  /** True once the week has fully closed in the planning time zone. */
  closed: boolean;
  totals: Counts;
  totalsSentence: string;
  habits: HabitWeekSummaryDto[];
  /** Private habits left out of the summary (0 when the owner reveals private names or asked to include them). */
  privateHidden: number;
  tasks: { done: number; dropped: number; createdOpen: number };
  blocks: { planned: number; done: number; skipped: number };
  mainCommitments: { set: number; completed: number };
  urges: number;
  review: ReviewRecordDto | null;
  previous: ReviewRecordDto | null;
  /** The same totals for the week before (same private-habit rule); null when nothing was scheduled then. */
  previousTotals: Counts | null;
  /** Up to three pattern sentences across the habits shown (private ones only when revealed). */
  patterns: HabitPatternDto[];
}

// ---- Urges and resets (phase 3) ---------------------------------------------

export const UrgeCreateSchema = z.object({
  habitId: UuidSchema,
  localDate: LocalDateSchema,
  note: z.string().trim().max(300).nullable().optional(),
});
export type UrgeCreate = z.infer<typeof UrgeCreateSchema>;

export const ResetStartSchema = z.object({
  chosenAction: z.string().trim().min(1).max(120).optional(),
});
export type ResetStart = z.infer<typeof ResetStartSchema>;

export const ResetOutcomeSchema = z.enum(["urge_passed", "lapse", "dismissed"]);
export type ResetOutcome = z.infer<typeof ResetOutcomeSchema>;

export const ResetEndSchema = z.object({
  outcome: ResetOutcomeSchema,
  /** Optional note stored with the urge log when the outcome is urge_passed. */
  note: z.string().trim().max(300).nullable().optional(),
});
export type ResetEnd = z.infer<typeof ResetEndSchema>;

export interface UrgeDto {
  id: string;
  habitId: string;
  clientEntryId: string;
  localDate: LocalDate;
  loggedAt: string;
  note: string | null;
  viaReset: boolean;
  deletedAt: string | null;
}

export interface ResetSessionDto {
  id: string;
  habitId: string;
  localDate: LocalDate;
  startedAt: string;
  chosenAction: string | null;
  endedAt: string | null;
  outcome: ResetOutcome | null;
}

/** Shown above the check-ins on Today while a reset is active. Carries the (possibly masked) habit summary. */
export interface ActiveResetDto {
  session: ResetSessionDto;
  habit: HabitDto;
}

export const RuleVersionCreateSchema = z.object({
  rule: HabitRuleSchema,
  /** Planning date from which the new rule applies; defaults to today. Never in the past. */
  effectiveFrom: LocalDateSchema.optional(),
});
export type RuleVersionCreate = z.infer<typeof RuleVersionCreateSchema>;

const Value = z.number().min(0).max(1_000_000_000);
const Note = z.string().trim().max(2000);
const NextAction = z.string().trim().max(300);

export const CheckinCreateSchema = z.object({
  habitId: UuidSchema,
  entryType: EntryTypeSchema,
  localDate: LocalDateSchema,
  value: Value.nullable().optional(),
  note: Note.nullable().optional(),
  nextAction: NextAction.nullable().optional(),
});
export type CheckinCreate = z.infer<typeof CheckinCreateSchema>;

export const CheckinCorrectionSchema = z
  .object({
    entryType: EntryTypeSchema.optional(),
    localDate: LocalDateSchema.optional(),
    value: Value.nullable().optional(),
    note: Note.nullable().optional(),
    nextAction: NextAction.nullable().optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((o) => ["entryType", "localDate", "value", "note", "nextAction"].some((k) => (o as Record<string, unknown>)[k] !== undefined), {
    message: "Nothing to correct",
  });
export type CheckinCorrection = z.infer<typeof CheckinCorrectionSchema>;

export const CheckinDeleteSchema = z.object({ reason: z.string().trim().max(300).optional() });

/**
 * Reflection after a check-in (e.g. the one question after a lapse). Fills note / next action on a
 * recent entry without creating a revision – it completes the check-in rather than correcting it.
 */
export const CheckinReflectionSchema = z
  .object({
    note: Note.nullable().optional(),
    nextAction: NextAction.nullable().optional(),
  })
  .refine((o) => o.note !== undefined || o.nextAction !== undefined, { message: "Nothing to add" });
export type CheckinReflection = z.infer<typeof CheckinReflectionSchema>;

// ---- Response types ------------------------------------------------------------

export interface RuleVersionDto {
  id: string;
  version: number;
  effectiveFrom: LocalDate;
  rule: HabitRule;
  sentence: string;
  createdAt: string;
}

export interface CheckinRevisionDto {
  id: string;
  entryType: EntryType;
  localDate: LocalDate;
  value: number | null;
  note: string | null;
  nextAction: string | null;
  replacedAt: string;
  reason: string | null;
}

export interface CheckinDto {
  id: string;
  habitId: string;
  clientEntryId: string;
  entryType: EntryType;
  localDate: LocalDate;
  value: number | null;
  note: string | null;
  nextAction: string | null;
  recordedAt: string;
  isLate: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  revisions?: CheckinRevisionDto[];
}

/** Summary used in lists and on Today. Private habits are masked unless `masked` is false (detail page). */
export interface HabitDto {
  id: string;
  kind: HabitKind;
  /** Display name; for private habits outside their detail page this is the discreet label. */
  name: string;
  isPrivate: boolean;
  displayLabel: string | null;
  masked: boolean;
  sortOrder: number;
  createdAt: string;
  archivedAt: string | null;
  /** Current rule; omitted when masked. */
  rule: HabitRule | null;
  ruleVersion: number;
  ruleEffectiveFrom: LocalDate;
  sentence: string | null;
  /** Reset-flow context; null / empty when masked. */
  reason: string | null;
  alternatives: string[];
  /** Links; null when masked. */
  sourceNoteId: string | null;
  linkedTaskId: string | null;
  streaks: Streaks;
  current: PeriodResult | null;
  today: LocalDate;
  /** End of the pause that contains today, if the habit is paused right now. */
  pausedUntil: LocalDate | null;
}

/** A pattern sentence attached to a habit (name masked like everywhere else). */
export interface HabitPatternDto {
  habitId: string;
  habitName: string;
  pattern: Pattern;
}

export interface HabitDetailDto extends HabitDto {
  masked: false;
  rule: HabitRule;
  sentence: string;
  example: string;
  ruleVersions: RuleVersionDto[];
  entries: CheckinDto[];
  periods: PeriodResult[];
  counts: Counts;
  allCounts: Counts;
  range: { from: LocalDate; to: LocalDate };
  urges: UrgeDto[];
  urgeCounts: { last7: number; last30: number };
  activeReset: ResetSessionDto | null;
  /** All pauses of this habit, oldest first. */
  pauses: PauseDto[];
  /** Patterns as sentences with a denominator, at most three; empty until there is enough evidence (Phase E). */
  patterns: HabitPatternDto[];
}

export interface TodayItemDto {
  habit: HabitDto;
  entries: CheckinDto[];
}

export interface TodayDto {
  date: LocalDate;
  /** Minute of the planning day at request time (0–1439). */
  nowMinute: number;
  items: TodayItemDto[];
  activeResets: ActiveResetDto[];
  mainCommitment: DayPlanDto | null;
  nextBlock: BlockDto | null;
  /** Blocks still open today, for context under the next block. */
  blocksLeft: number;
  /** Today's journal note id, if one exists. */
  journalNoteId: string | null;
  /** Open tasks due today or overdue, earliest first. */
  dueTasks: TaskDto[];
  /** Set during the first three days of a week while last week has no completed review (and there was something to review). */
  reviewNudge: { weekStart: LocalDate } | null;
  /** All of today's blocks, chronological – the agenda. `nextBlock` is derived from them. */
  blocks: BlockDto[];
  /** Habits whose day period yesterday closed without a check-in (names masked like everywhere else). */
  yesterdayUnlogged: Array<{ habitId: string; name: string }>;
  /** Active pauses that end today or within the next two days. */
  pausesEnding: Array<{ habitId: string; name: string; until: LocalDate }>;
  /** When the owner closed the day (Close the day); null while the day is open. */
  dayClosedAt: string | null;
  /** The habit flagged as hard today in the morning pass, if any. */
  hardHabitId: string | null;
}

export interface CheckinResultDto {
  checkin: CheckinDto;
  habit: HabitDto;
  created: boolean;
}

export const ExportSchema = z.object({
  schemaVersion: z.literal(2),
  exportedAt: IsoTimestampSchema,
  settings: SettingsSchema,
  notes: z.array(NoteSchema),
  noteConflicts: z.array(NoteConflictSchema),
  habits: z.array(z.record(z.string(), z.unknown())),
  habitRuleVersions: z.array(z.record(z.string(), z.unknown())),
  checkins: z.array(z.record(z.string(), z.unknown())),
  checkinRevisions: z.array(z.record(z.string(), z.unknown())),
  urgeLogs: z.array(z.record(z.string(), z.unknown())),
  resetSessions: z.array(z.record(z.string(), z.unknown())),
  habitPauses: z.array(z.record(z.string(), z.unknown())),
  projects: z.array(z.record(z.string(), z.unknown())),
  tasks: z.array(z.record(z.string(), z.unknown())),
  planBlocks: z.array(z.record(z.string(), z.unknown())),
  dayPlans: z.array(z.record(z.string(), z.unknown())),
  reviews: z.array(z.record(z.string(), z.unknown())),
});
export type ExportDocument = z.infer<typeof ExportSchema>;
