import { z } from "zod";
import type { LocalDate } from "./calendar.js";
import type { HabitKind, HabitRule } from "./rules.js";

export const EntryTypeSchema = z.enum(["build_done", "build_skip", "reduce_event", "reduce_close", "quit_kept", "quit_broke"]);
export type EntryType = z.infer<typeof EntryTypeSchema>;

export const ENTRY_TYPES_BY_KIND: Record<HabitKind, readonly EntryType[]> = {
  build: ["build_done", "build_skip"],
  reduce: ["reduce_event", "reduce_close"],
  quit: ["quit_kept", "quit_broke"],
};

export function entryTypeMatchesKind(kind: HabitKind, entryType: EntryType): boolean {
  return ENTRY_TYPES_BY_KIND[kind].includes(entryType);
}

/** Whether an entry type carries a numeric value. */
export function entryTypeNeedsValue(entryType: EntryType): "required" | "optional" | "none" {
  switch (entryType) {
    case "build_done":
      return "optional"; // boolean habits log without a value
    case "reduce_event":
    case "reduce_close":
      return "required";
    default:
      return "none";
  }
}

/** The subset of a check-in the engine needs. */
export interface EngineEntry {
  id: string;
  entryType: EntryType;
  localDate: LocalDate;
  value: number | null;
  isLate: boolean;
  deletedAt?: string | null;
}

export interface RuleVersion {
  version: number;
  effectiveFrom: LocalDate;
  rule: HabitRule;
}

export interface PlanningSettings {
  timezone: string;
  /** 0 = Sunday … 6 = Saturday */
  weekStart: number;
  /** Minute of the calendar day at which the planning day starts (0–359); undefined/null = midnight. */
  dayStartMinute?: number | null;
}
