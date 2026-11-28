// Assembles habit DTOs: loads rows, runs the pure engine, serialises. All reads happen inside the caller's owner transaction.
import {
  addDays,
  type CheckinDto,
  type CheckinRevisionDto,
  type EngineEntry,
  evaluateHabit,
  type Evaluation,
  type HabitDetailDto,
  type HabitDto,
  type HabitPatternDto,
  hourHistogram,
  type LocalDate,
  maxLocalDate,
  patternsFor,
  planningDateOf,
  type PlanningSettings,
  type ResetSessionDto,
  ruleExample,
  ruleSentence,
  type RuleVersion,
  type RuleVersionDto,
  type UrgeDto,
} from "@thread/core";
import type { Tx } from "@thread/db";
import type { CheckinRevisionRow, CheckinRow } from "../repos/checkins.js";
import { listCheckins, listCheckinsForHabits, listRevisions } from "../repos/checkins.js";
import type { HabitRow, RuleVersionRow } from "../repos/habits.js";
import { listHabits, listRuleVersions, listRuleVersionsForHabits } from "../repos/habits.js";
import { getActiveReset, type ResetRow } from "../repos/resets.js";
import { listUrges, type UrgeRow } from "../repos/urges.js";
import { listPauses, listPausesForHabits, type PauseRow } from "../repos/pauses.js";
import type { PauseDto } from "@thread/core";

const PRIVATE_FALLBACK_LABEL = "Private habit";
const DEFAULT_DETAIL_DAYS = 90;

export function toRuleVersions(rows: RuleVersionRow[]): RuleVersion[] {
  return rows.map((r) => ({ version: r.version, effectiveFrom: r.effectiveFrom, rule: r.rule }));
}

export function toEngineEntries(rows: CheckinRow[]): EngineEntry[] {
  return rows.map((r) => ({ id: r.id, entryType: r.entryType, localDate: r.localDate, value: r.value, isLate: r.isLate, deletedAt: r.deletedAt?.toISOString() ?? null }));
}

export function toCheckinDto(row: CheckinRow, revisions?: CheckinRevisionRow[]): CheckinDto {
  return {
    id: row.id,
    habitId: row.habitId,
    clientEntryId: row.clientEntryId,
    entryType: row.entryType,
    localDate: row.localDate,
    value: row.value,
    note: row.note,
    nextAction: row.nextAction,
    recordedAt: row.recordedAt.toISOString(),
    isLate: row.isLate,
    editedAt: row.editedAt?.toISOString() ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    ...(revisions ? { revisions: revisions.map(toRevisionDto) } : {}),
  };
}

export function toRevisionDto(row: CheckinRevisionRow): CheckinRevisionDto {
  return {
    id: row.id,
    entryType: row.entryType,
    localDate: row.localDate,
    value: row.value,
    note: row.note,
    nextAction: row.nextAction,
    replacedAt: row.replacedAt.toISOString(),
    reason: row.reason,
  };
}

export function toRuleVersionDto(row: RuleVersionRow): RuleVersionDto {
  return { id: row.id, version: row.version, effectiveFrom: row.effectiveFrom, rule: row.rule, sentence: ruleSentence(row.rule), createdAt: row.createdAt.toISOString() };
}

export function toUrgeDto(row: UrgeRow): UrgeDto {
  return {
    id: row.id,
    habitId: row.habitId,
    clientEntryId: row.clientEntryId,
    localDate: row.localDate,
    loggedAt: row.loggedAt.toISOString(),
    note: row.note,
    viaReset: row.viaReset,
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

export function toResetDto(row: ResetRow): ResetSessionDto {
  return {
    id: row.id,
    habitId: row.habitId,
    localDate: row.localDate,
    startedAt: row.startedAt.toISOString(),
    chosenAction: row.chosenAction,
    endedAt: row.endedAt?.toISOString() ?? null,
    outcome: row.outcome,
  };
}

export function evaluateRows(
  habit: HabitRow,
  versions: RuleVersionRow[],
  entries: CheckinRow[],
  settings: PlanningSettings,
  now: Date,
  range?: { from: LocalDate; to: LocalDate },
  pauses: PauseRow[] = [],
): Evaluation {
  return evaluateHabit({
    kind: habit.kind,
    ruleVersions: toRuleVersions(versions),
    entries: toEngineEntries(entries),
    settings,
    now,
    range,
    until: habit.archivedAt ? planningDateOf(habit.archivedAt, settings) : undefined,
    pauses: pauses.map((p) => ({ from: p.fromDate, to: p.toDate })),
  });
}

export function toPauseDto(row: PauseRow): PauseDto {
  return { id: row.id, habitId: row.habitId, from: row.fromDate, to: row.toDate, reason: row.reason, createdAt: row.createdAt.toISOString() };
}

/** Days of `range` covered by any pause. */
export function pausedDaysIn(pauses: PauseRow[], range: { from: LocalDate; to: LocalDate }): number {
  if (pauses.length === 0) return 0;
  let n = 0;
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) if (pauses.some((p) => p.fromDate <= d && d <= p.toDate)) n++;
  return n;
}

/** Summary DTO. Private habits are masked (discreet label, no rule, no reason) unless `unmask` is set. */
export function toHabitDto(habit: HabitRow, versions: RuleVersionRow[], ev: Evaluation, opts: { unmask?: boolean } = {}): HabitDto {
  const latest = versions[versions.length - 1]!;
  const masked = habit.isPrivate && !opts.unmask;
  return {
    id: habit.id,
    kind: habit.kind,
    name: masked ? (habit.displayLabel ?? PRIVATE_FALLBACK_LABEL) : habit.name,
    isPrivate: habit.isPrivate,
    displayLabel: habit.displayLabel,
    masked,
    sortOrder: habit.sortOrder,
    createdAt: habit.createdAt.toISOString(),
    archivedAt: habit.archivedAt?.toISOString() ?? null,
    rule: masked ? null : latest.rule,
    ruleVersion: latest.version,
    ruleEffectiveFrom: latest.effectiveFrom,
    sentence: masked ? null : ruleSentence(latest.rule),
    reason: masked ? null : habit.reason,
    alternatives: masked ? [] : habit.alternatives,
    sourceNoteId: masked ? null : habit.sourceNoteId,
    linkedTaskId: masked ? null : habit.linkedTaskId,
    streaks: ev.streaks,
    current: ev.current,
    today: ev.today,
    pausedUntil: ev.pausedUntil,
  };
}

export interface LoadedHabit {
  habit: HabitRow;
  versions: RuleVersionRow[];
  entries: CheckinRow[];
  pauses: PauseRow[];
  ev: Evaluation;
}

/** Loads and evaluates all habits of the owner (archived ones only on request). */
export async function loadHabits(tx: Tx, ownerId: string, settings: PlanningSettings, now: Date, opts: { includeArchived?: boolean } = {}): Promise<LoadedHabit[]> {
  const rows = await listHabits(tx, ownerId, opts);
  const ids = rows.map((h) => h.id);
  const [versionsByHabit, entriesByHabit, pausesByHabit] = await Promise.all([listRuleVersionsForHabits(tx, ownerId, ids), listCheckinsForHabits(tx, ownerId, ids), listPausesForHabits(tx, ownerId, ids)]);
  return rows.map((habit) => {
    const versions = versionsByHabit.get(habit.id) ?? [];
    const entries = entriesByHabit.get(habit.id) ?? [];
    const pauses = pausesByHabit.get(habit.id) ?? [];
    return { habit, versions, entries, pauses, ev: evaluateRows(habit, versions, entries, settings, now, undefined, pauses) };
  });
}

export async function loadHabit(tx: Tx, ownerId: string, habit: HabitRow, settings: PlanningSettings, now: Date, range?: { from: LocalDate; to: LocalDate }): Promise<LoadedHabit> {
  const [versions, entries, pauses] = await Promise.all([listRuleVersions(tx, ownerId, habit.id), listCheckins(tx, ownerId, habit.id), listPauses(tx, ownerId, habit.id)]);
  return { habit, versions, entries, pauses, ev: evaluateRows(habit, versions, entries, settings, now, range, pauses) };
}

export async function toHabitDetailDto(tx: Tx, ownerId: string, loaded: LoadedHabit, range: { from: LocalDate; to: LocalDate }, timeZone: string): Promise<HabitDetailDto> {
  const base = toHabitDto(loaded.habit, loaded.versions, loaded.ev, { unmask: true });
  const latest = loaded.versions[loaded.versions.length - 1]!;
  const entriesInRange = loaded.entries.filter((e) => e.localDate >= range.from && e.localDate <= range.to);
  const isQuit = loaded.habit.kind === "quit";
  const [revisionLists, urgesAll, activeReset] = await Promise.all([
    Promise.all(entriesInRange.filter((e) => e.editedAt).map((e) => listRevisions(tx, ownerId, e.id))),
    // All urges (not just 30 days): the urge-window pattern needs the whole record; only quit habits log urges.
    isQuit ? listUrges(tx, ownerId, loaded.habit.id) : Promise.resolve([] as UrgeRow[]),
    getActiveReset(tx, ownerId, loaded.habit.id),
  ]);
  const urges30 = urgesAll.filter((u) => u.localDate >= addDays(loaded.ev.today, -29));
  const revisionsById = new Map<string, CheckinRevisionRow[]>();
  for (const list of revisionLists) if (list[0]) revisionsById.set(list[0].checkinId, list);
  const since7 = addDays(loaded.ev.today, -6);
  const urgesInRange = range.from <= addDays(loaded.ev.today, -29) ? urges30 : urges30.filter((u) => u.localDate >= range.from);
  return {
    ...base,
    masked: false,
    rule: latest.rule,
    sentence: ruleSentence(latest.rule),
    example: ruleExample(latest.rule),
    ruleVersions: loaded.versions.map(toRuleVersionDto),
    entries: entriesInRange.map((e) => toCheckinDto(e, revisionsById.get(e.id))),
    periods: loaded.ev.periods.filter((p) => p.end >= range.from && p.start <= range.to),
    counts: loaded.ev.counts,
    allCounts: loaded.ev.allCounts,
    range,
    urges: urgesInRange.map(toUrgeDto),
    urgeCounts: { last7: urges30.filter((u) => u.localDate >= since7).length, last30: urges30.length },
    activeReset: activeReset ? toResetDto(activeReset) : null,
    pauses: loaded.pauses.map(toPauseDto),
    patterns: habitPatterns(loaded, urgesAll, timeZone, base.name),
  };
}

/** Pattern sentences for one habit; `name` is whatever the caller may show (label or real name). */
export function habitPatterns(loaded: LoadedHabit, urges: UrgeRow[], timeZone: string, name: string): HabitPatternDto[] {
  const urgeHours = loaded.habit.kind === "quit" ? hourHistogram(urges.map((u) => u.loggedAt), timeZone) : undefined;
  return patternsFor({ periods: loaded.ev.periods, urgeHours }).map((pattern) => ({ habitId: loaded.habit.id, habitName: name, pattern }));
}

/** Default detail window: the last 90 days, never before the habit started. */
export function defaultRange(versions: RuleVersionRow[], today: LocalDate): { from: LocalDate; to: LocalDate } {
  const start = versions[0]?.effectiveFrom ?? today;
  return { from: maxLocalDate(start, addDays(today, -(DEFAULT_DETAIL_DAYS - 1))), to: today };
}
