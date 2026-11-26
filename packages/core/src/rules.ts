import { z } from "zod";

export const HabitKindSchema = z.enum(["build", "reduce", "quit"]);
export type HabitKind = z.infer<typeof HabitKindSchema>;

export const WeekdaySchema = z.number().int().min(0).max(6);

// ---- Build -------------------------------------------------------------------

export const BuildScheduleSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("daily") }),
  z.object({
    type: z.literal("weekdays"),
    days: z
      .array(WeekdaySchema)
      .min(1)
      .max(7)
      .refine((d) => new Set(d).size === d.length, { message: "Weekdays must be distinct" }),
  }),
  z.object({ type: z.literal("weekly"), targetDays: z.number().int().min(1).max(7) }),
]);
export type BuildSchedule = z.infer<typeof BuildScheduleSchema>;

const measured = {
  /** Participation threshold; null means "same as target". */
  minimum: z.number().positive().nullable(),
  target: z.number().positive(),
};

export const BuildMeasureSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("boolean") }),
  z.object({ type: z.literal("duration"), ...measured }).refine((m) => m.minimum === null || m.minimum <= m.target, {
    message: "Minimum cannot exceed the target",
  }),
  z
    .object({ type: z.literal("quantity"), unit: z.string().trim().min(1).max(20), ...measured })
    .refine((m) => m.minimum === null || m.minimum <= m.target, { message: "Minimum cannot exceed the target" }),
]);
export type BuildMeasure = z.infer<typeof BuildMeasureSchema>;

export const BuildRuleSchema = z.object({
  kind: z.literal("build"),
  /** What to do, imperative: "write", "read 20 pages", "meditate". */
  action: z.string().trim().min(1).max(120),
  /** Optional trigger: "After coffee". */
  cue: z.string().trim().max(120).optional(),
  schedule: BuildScheduleSchema,
  measure: BuildMeasureSchema,
});
export type BuildRule = z.infer<typeof BuildRuleSchema>;

// ---- Reduce ------------------------------------------------------------------

export const ReduceRuleSchema = z.object({
  kind: z.literal("reduce"),
  /** Noun phrase: "scrolling" (duration) or plural noun for counts: "coffees". */
  behavior: z.string().trim().min(1).max(120),
  limit: z.object({
    measure: z.enum(["duration", "count"]),
    /** Minutes for duration, pieces for count. */
    max: z.number().positive(),
  }),
  period: z.enum(["day", "week"]),
});
export type ReduceRule = z.infer<typeof ReduceRuleSchema>;

// ---- Quit --------------------------------------------------------------------

export const QuitRuleSchema = z.object({
  kind: z.literal("quit"),
  /** The rule in one sentence, written by the owner. */
  statement: z.string().trim().min(1).max(200),
  /** Exactly what counts as breaking the rule. */
  breakDefinition: z.string().trim().min(1).max(300),
  /** Shown in the reset flow (phase 3). */
  reason: z.string().trim().max(300).optional(),
  /** Pre-chosen alternative actions for the reset flow (phase 3). */
  alternatives: z.array(z.string().trim().min(1).max(120)).max(5).optional(),
});
export type QuitRule = z.infer<typeof QuitRuleSchema>;

export const HabitRuleSchema = z.discriminatedUnion("kind", [BuildRuleSchema, ReduceRuleSchema, QuitRuleSchema]);
export type HabitRule = z.infer<typeof HabitRuleSchema>;

/** Whether periods of this rule are days or planning weeks. */
export function periodScopeOf(rule: HabitRule): "day" | "week" {
  if (rule.kind === "build") return rule.schedule.type === "weekly" ? "week" : "day";
  if (rule.kind === "reduce") return rule.period;
  return "day";
}

/** Effective participation threshold for a measured build habit. */
export function minimumOf(measure: BuildMeasure): number {
  if (measure.type === "boolean") return 1;
  return measure.minimum ?? measure.target;
}

export function targetOf(measure: BuildMeasure): number {
  return measure.type === "boolean" ? 1 : measure.target;
}
