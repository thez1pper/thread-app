// Optimistic check-ins (implementation plan, Phase C2): the web shows the state a check-in will have before the
// server answers, using the same period rules the engine applies. The server's answer still replaces it.
import { evaluatePeriodWith, type PeriodResult } from "./engine.js";
import type { EngineEntry } from "./entries.js";
import type { HabitRule } from "./rules.js";

/** The current period with `entry` added (or replaced, by id). */
export function applyEntryOptimistically(current: PeriodResult, rule: HabitRule, periodEntries: EngineEntry[], entry: EngineEntry): PeriodResult {
  const entries = [...periodEntries.filter((e) => e.id !== entry.id && !e.deletedAt), entry];
  const r = evaluatePeriodWith(rule, current, entries, current.closed);
  return { ...current, state: r.state, progress: r.progress, entryIds: r.entryIds, hasLateEntries: r.hasLateEntries };
}

/** The current period without the entry `entryId` (undo). */
export function removeEntryOptimistically(current: PeriodResult, rule: HabitRule, periodEntries: EngineEntry[], entryId: string): PeriodResult {
  const entries = periodEntries.filter((e) => e.id !== entryId && !e.deletedAt);
  const r = evaluatePeriodWith(rule, current, entries, current.closed);
  return { ...current, state: r.state, progress: r.progress, entryIds: r.entryIds, hasLateEntries: r.hasLateEntries };
}
