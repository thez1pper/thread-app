// Drizzle schema used for typed queries. The SQL files in ../migrations are the source of truth;
// test/rls-meta.test.ts verifies that both agree column by column.
import type { EntryType, HabitKind, HabitRule } from "@thread/core";
import { sql } from "drizzle-orm";
import { boolean, date, doublePrecision, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const tz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
/** Planning dates travel as "YYYY-MM-DD" strings (both drivers are configured to leave DATE values unparsed). */
const planningDate = (name: string) => date(name, { mode: "string" });

export const owners = pgTable("owners", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  clerkUserId: text("clerk_user_id").notNull().unique(),
  email: text("email"),
  createdAt: tz("created_at").notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  ownerId: uuid("owner_id")
    .primaryKey()
    .references(() => owners.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("Europe/Berlin"),
  weekStart: smallint("week_start").notNull().default(1),
  revision: integer("revision").notNull().default(1),
  updatedAt: tz("updated_at").notNull().defaultNow(),
  showPrivateNames: boolean("show_private_names").notNull().default(false),
  onboardingDoneAt: tz("onboarding_done_at"),
  dayStartMinute: smallint("day_start_minute").notNull().default(0),
});

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    body: text("body").notNull().default(""),
    revision: integer("revision").notNull().default(1),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
    deletedAt: tz("deleted_at"),
    habitId: uuid("habit_id"),
    dayDate: planningDate("day_date"),
  },
  (t) => [index("notes_owner_updated_idx").on(t.ownerId, t.updatedAt)],
);

export const noteConflicts = pgTable(
  "note_conflicts",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    noteId: uuid("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    baseRevision: integer("base_revision").notNull(),
    body: text("body").notNull(),
    createdAt: tz("created_at").notNull().defaultNow(),
    resolvedAt: tz("resolved_at"),
  },
  (t) => [index("note_conflicts_owner_note_idx").on(t.ownerId, t.noteId)],
);

export const habits = pgTable(
  "habits",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    kind: text("kind").$type<HabitKind>().notNull(),
    name: text("name").notNull(),
    isPrivate: boolean("is_private").notNull().default(false),
    displayLabel: text("display_label"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
    archivedAt: tz("archived_at"),
    reason: text("reason"),
    alternatives: jsonb("alternatives").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    sourceNoteId: uuid("source_note_id"),
    linkedTaskId: uuid("linked_task_id"),
  },
  (t) => [index("habits_owner_idx").on(t.ownerId, t.archivedAt, t.sortOrder)],
);

export const habitRuleVersions = pgTable(
  "habit_rule_versions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    habitId: uuid("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    effectiveFrom: planningDate("effective_from").notNull(),
    rule: jsonb("rule").$type<HabitRule>().notNull(),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("habit_rule_versions_habit_id_version_key").on(t.habitId, t.version),
    index("habit_rule_versions_owner_habit_idx").on(t.ownerId, t.habitId, t.effectiveFrom),
  ],
);

export const checkins = pgTable(
  "checkins",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    habitId: uuid("habit_id")
      .notNull()
      .references(() => habits.id, { onDelete: "cascade" }),
    clientEntryId: uuid("client_entry_id").notNull(),
    entryType: text("entry_type").$type<EntryType>().notNull(),
    localDate: planningDate("local_date").notNull(),
    value: doublePrecision("value"),
    note: text("note"),
    nextAction: text("next_action"),
    recordedAt: tz("recorded_at").notNull().defaultNow(),
    isLate: boolean("is_late").notNull().default(false),
    editedAt: tz("edited_at"),
    deletedAt: tz("deleted_at"),
    updatedAt: tz("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("checkins_owner_id_client_entry_id_key").on(t.ownerId, t.clientEntryId),
    index("checkins_owner_habit_date_idx").on(t.ownerId, t.habitId, t.localDate),
    index("checkins_owner_updated_idx").on(t.ownerId, t.updatedAt),
  ],
);

export const checkinRevisions = pgTable(
  "checkin_revisions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    checkinId: uuid("checkin_id")
      .notNull()
      .references(() => checkins.id, { onDelete: "cascade" }),
    entryType: text("entry_type").$type<EntryType>().notNull(),
    localDate: planningDate("local_date").notNull(),
    value: doublePrecision("value"),
    note: text("note"),
    nextAction: text("next_action"),
    replacedAt: tz("replaced_at").notNull().defaultNow(),
    reason: text("reason"),
  },
  (t) => [index("checkin_revisions_owner_checkin_idx").on(t.ownerId, t.checkinId)],
);

export const urgeLogs = pgTable(
  "urge_logs",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    habitId: uuid("habit_id").notNull(),
    clientEntryId: uuid("client_entry_id").notNull(),
    localDate: planningDate("local_date").notNull(),
    loggedAt: tz("logged_at").notNull().defaultNow(),
    note: text("note"),
    viaReset: boolean("via_reset").notNull().default(false),
    deletedAt: tz("deleted_at"),
  },
  (t) => [uniqueIndex("urge_logs_owner_id_client_entry_id_key").on(t.ownerId, t.clientEntryId), index("urge_logs_owner_habit_date_idx").on(t.ownerId, t.habitId, t.localDate)],
);

export type ResetOutcome = "urge_passed" | "lapse" | "dismissed";

export const resetSessions = pgTable(
  "reset_sessions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    habitId: uuid("habit_id").notNull(),
    localDate: planningDate("local_date").notNull(),
    startedAt: tz("started_at").notNull().defaultNow(),
    chosenAction: text("chosen_action"),
    endedAt: tz("ended_at"),
    outcome: text("outcome").$type<ResetOutcome>(),
  },
  (t) => [index("reset_sessions_owner_started_idx").on(t.ownerId, t.startedAt)],
);

/** Pauses: paused days are not scheduled (migration 0018). */
export const habitPauses = pgTable(
  "habit_pauses",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    habitId: uuid("habit_id").notNull(),
    fromDate: planningDate("from_date").notNull(),
    toDate: planningDate("to_date").notNull(),
    reason: text("reason"),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
  },
  (t) => [index("habit_pauses_owner_habit_idx").on(t.ownerId, t.habitId, t.fromDate)],
);

/** Web Push subscriptions of the owner's devices (migration 0021). Device credentials, not content. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    label: text("label"),
    createdAt: tz("created_at").notNull().defaultNow(),
    lastSentAt: tz("last_sent_at"),
    failures: integer("failures").notNull().default(0),
  },
  (t) => [index("push_subscriptions_owner_idx").on(t.ownerId)],
);

/**
 * Reminder registry (migration 0021): who wants a daily reminder at what time. Readable as a whole by the
 * scheduler (it holds no content), writable only by the owner.
 */
export const reminders = pgTable("reminders", {
  ownerId: uuid("owner_id")
    .primaryKey()
    .references(() => owners.id, { onDelete: "cascade" }),
  minute: smallint("minute").notNull(),
  lastSentDate: planningDate("last_sent_date"),
  updatedAt: tz("updated_at").notNull().defaultNow(),
});

export type TaskStatus = "open" | "done" | "dropped";
export type BlockStatus = "planned" | "started" | "done" | "skipped";

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
    archivedAt: tz("archived_at"),
  },
  (t) => [index("projects_owner_idx").on(t.ownerId, t.archivedAt, t.sortOrder)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    projectId: uuid("project_id"),
    title: text("title").notNull(),
    notes: text("notes"),
    status: text("status").$type<TaskStatus>().notNull().default("open"),
    dueDate: planningDate("due_date"),
    sortOrder: integer("sort_order").notNull().default(0),
    habitId: uuid("habit_id"),
    noteId: uuid("note_id"),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
    completedAt: tz("completed_at"),
    deletedAt: tz("deleted_at"),
  },
  (t) => [
    index("tasks_owner_status_idx").on(t.ownerId, t.status, t.sortOrder),
    index("tasks_owner_project_idx").on(t.ownerId, t.projectId),
    index("tasks_owner_updated_idx").on(t.ownerId, t.updatedAt),
  ],
);

export const planBlocks = pgTable(
  "plan_blocks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    localDate: planningDate("local_date").notNull(),
    startMinute: smallint("start_minute").notNull(),
    durationMin: smallint("duration_min").notNull(),
    title: text("title").notNull(),
    taskId: uuid("task_id"),
    habitId: uuid("habit_id"),
    note: text("note"),
    status: text("status").$type<BlockStatus>().notNull().default("planned"),
    startedAt: tz("started_at"),
    completedAt: tz("completed_at"),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
    deletedAt: tz("deleted_at"),
  },
  (t) => [index("plan_blocks_owner_date_idx").on(t.ownerId, t.localDate, t.startMinute), index("plan_blocks_owner_updated_idx").on(t.ownerId, t.updatedAt)],
);

export const dayPlans = pgTable(
  "day_plans",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    localDate: planningDate("local_date").notNull(),
    mainTaskId: uuid("main_task_id"),
    mainText: text("main_text"),
    completedAt: tz("completed_at"),
    /** Set by "Close the day"; never implies anything was logged. */
    closedAt: tz("closed_at"),
    /** The rule the owner flagged as hard today (morning pass). */
    hardHabitId: uuid("hard_habit_id"),
    updatedAt: tz("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.localDate] })],
);

export type ChangeKind = "rule" | "block" | "task" | "note" | "none";

export const reviews = pgTable(
  "reviews",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
    weekStart: planningDate("week_start").notNull(),
    obstacle: text("obstacle"),
    change: text("change"),
    changeKind: text("change_kind").$type<ChangeKind>(),
    changeRefId: uuid("change_ref_id"),
    completedAt: tz("completed_at"),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.weekStart] })],
);

/** Tables that carry owner-scoped data. Every entry must have RLS + policies (enforced by tests). */
export const ownedTables = {
  settings,
  notes,
  noteConflicts,
  habits,
  habitRuleVersions,
  checkins,
  checkinRevisions,
  urgeLogs,
  resetSessions,
  habitPauses,
  projects,
  tasks,
  planBlocks,
  dayPlans,
  reviews,
  pushSubscriptions,
  reminders,
} as const;
