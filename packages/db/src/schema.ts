// Drizzle schema used for typed queries. The SQL files in ../migrations are the source of truth;
// test/rls-meta.test.ts verifies that both agree column by column.
import { sql } from "drizzle-orm";
import { index, integer, pgTable, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";

const tz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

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

/** Tables that carry owner-scoped data. Every entry must have RLS + policies (enforced by tests). */
export const ownedTables = { settings, notes, noteConflicts } as const;
