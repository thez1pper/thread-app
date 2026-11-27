import { z } from "zod";

// ---- Shared primitives -----------------------------------------------------

const knownTimeZones = new Set<string>(Intl.supportedValuesOf("timeZone"));

/** IANA time zone identifier that this runtime can actually resolve. */
export const TimeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((tz) => tz === "UTC" || knownTimeZones.has(tz), { message: "Unknown IANA time zone" });

/** 0 = Sunday … 6 = Saturday. Default planning week starts on Monday (1). */
export const WeekStartSchema = z.number().int().min(0).max(6);
/** Start of the planning day as a minute of the calendar day: 0 (midnight) … 359 (05:59). */
export const DayStartMinuteSchema = z.number().int().min(0).max(359);

export const UuidSchema = z.uuid();

/** ISO-8601 timestamp as produced by Date#toISOString(). */
export const IsoTimestampSchema = z.iso.datetime();

export const DEFAULT_TIMEZONE = "Europe/Berlin";
export const DEFAULT_WEEK_START = 1;

// ---- Settings --------------------------------------------------------------

export const SettingsSchema = z.object({
  timezone: TimeZoneSchema,
  weekStart: WeekStartSchema,
  /** Reveal private habit names in lists and on Today (default: masked). */
  showPrivateNames: z.boolean(),
  /** When the introduction was finished or skipped; null shows it on the next visit to Today without habits. */
  onboardingDoneAt: IsoTimestampSchema.nullable(),
  /** Minute of the calendar day at which the planning day starts (0 = midnight, 240 = 04:00); late nights belong to the day before. */
  dayStartMinute: DayStartMinuteSchema,
  revision: z.number().int().positive(),
  updatedAt: IsoTimestampSchema,
});
export type Settings = z.infer<typeof SettingsSchema>;

export const SettingsUpdateSchema = z
  .object({
    timezone: TimeZoneSchema.optional(),
    weekStart: WeekStartSchema.optional(),
    showPrivateNames: z.boolean().optional(),
    onboardingDone: z.boolean().optional(),
    dayStartMinute: DayStartMinuteSchema.optional(),
  })
  .refine((o) => o.timezone !== undefined || o.weekStart !== undefined || o.showPrivateNames !== undefined || o.onboardingDone !== undefined || o.dayStartMinute !== undefined, {
    message: "Nothing to update",
  });
export type SettingsUpdate = z.infer<typeof SettingsUpdateSchema>;

// ---- Notes -----------------------------------------------------------------

export const NOTE_BODY_MAX = 200_000;

export const NoteSchema = z.object({
  id: UuidSchema,
  body: z.string(),
  revision: z.number().int().positive(),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
  deletedAt: IsoTimestampSchema.nullable(),
  /** Note belongs to a habit (set when a note becomes a habit, or manually). */
  habitId: UuidSchema.nullable(),
  /** Daily journal note for a planning day. */
  dayDate: z.string().nullable(),
});
export type Note = z.infer<typeof NoteSchema>;

/** Client may pre-generate the id so that a retried create is idempotent. Unknown keys (e.g. owner_id) are dropped. */
export const NoteCreateSchema = z.object({
  id: UuidSchema.optional(),
  body: z.string().max(NOTE_BODY_MAX).default(""),
});
export type NoteCreate = z.infer<typeof NoteCreateSchema>;

export const NoteUpdateSchema = z.object({
  body: z.string().max(NOTE_BODY_MAX),
});
export type NoteUpdate = z.infer<typeof NoteUpdateSchema>;

export const NoteConflictSchema = z.object({
  id: UuidSchema,
  noteId: UuidSchema,
  baseRevision: z.number().int().positive(),
  body: z.string(),
  createdAt: IsoTimestampSchema,
  resolvedAt: IsoTimestampSchema.nullable(),
});
export type NoteConflict = z.infer<typeof NoteConflictSchema>;

// ---- Me / Export -----------------------------------------------------------

export const MeSchema = z.object({
  ownerId: UuidSchema,
  settings: SettingsSchema,
});
export type Me = z.infer<typeof MeSchema>;

export const ExportV1Schema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: IsoTimestampSchema,
  settings: SettingsSchema,
  notes: z.array(NoteSchema),
  noteConflicts: z.array(NoteConflictSchema),
});
export type ExportV1 = z.infer<typeof ExportV1Schema>;

// ---- API errors ------------------------------------------------------------

export const ApiErrorCode = z.enum([
  "unauthorized",
  "not_an_owner",
  "not_found",
  "validation",
  "precondition_required",
  "conflict",
  "rate_limited",
  "internal",
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCode>;

export const ApiErrorSchema = z.object({
  error: ApiErrorCode,
  message: z.string().optional(),
  requestId: z.string().optional(),
  /** Present on 409 for notes: the current server version. */
  current: NoteSchema.optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
