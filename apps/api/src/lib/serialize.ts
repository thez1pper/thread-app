import type { Note, NoteConflict, Settings } from "@thread/core";
import type { schema } from "@thread/db";

type SettingsRow = typeof schema.settings.$inferSelect;
type NoteRow = typeof schema.notes.$inferSelect;
type NoteConflictRow = typeof schema.noteConflicts.$inferSelect;

export function toSettingsDto(row: SettingsRow): Settings {
  return {
    timezone: row.timezone,
    weekStart: row.weekStart,
    showPrivateNames: row.showPrivateNames,
    onboardingDoneAt: row.onboardingDoneAt?.toISOString() ?? null,
    dayStartMinute: row.dayStartMinute,
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toNoteDto(row: NoteRow): Note {
  return {
    id: row.id,
    body: row.body,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
    habitId: row.habitId,
    dayDate: row.dayDate,
  };
}

export function toNoteConflictDto(row: NoteConflictRow): NoteConflict {
  return {
    id: row.id,
    noteId: row.noteId,
    baseRevision: row.baseRevision,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  };
}
