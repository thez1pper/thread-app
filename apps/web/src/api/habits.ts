import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  applyEntryOptimistically,
  removeEntryOptimistically,
  type CheckinCorrection,
  type CheckinCreate,
  type CheckinDto,
  type CheckinReflection,
  type CheckinResultDto,
  type EngineEntry,
  type HabitCreate,
  type HabitDetailDto,
  type HabitDto,
  type HabitRule,
  type HabitUpdate,
  type PeriodResult,
  type ResetOutcome,
  type ResetSessionDto,
  type RuleVersionDto,
  type TodayDto,
  type UrgeDto,
} from "@thread/core";
import { useToast } from "../design/components";
import { ApiRequestError } from "./client";
import { describeError, useApi } from "./hooks";
import { clearSyncFailure, reportSyncFailure } from "./sync";

export const habitKeys = {
  all: ["habits"] as const,
  detail: (id: string) => ["habits", id] as const,
  today: ["today"] as const,
};

function invalidateHabitData(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: habitKeys.all });
  void qc.invalidateQueries({ queryKey: habitKeys.today });
}

export function useHabits(opts: { includeArchived?: boolean } = {}) {
  const api = useApi();
  return useQuery({
    queryKey: [...habitKeys.all, { includeArchived: Boolean(opts.includeArchived) }],
    queryFn: async () => (await api<{ habits: HabitDto[] }>(`/api/habits${opts.includeArchived ? "?includeArchived=1" : ""}`)).data.habits,
    refetchInterval: 30_000,
  });
}

export function useHabit(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: habitKeys.detail(id ?? "none"),
    queryFn: async () => (await api<HabitDetailDto>(`/api/habits/${id}`)).data,
    enabled: Boolean(id),
    refetchInterval: 30_000,
    retry: (count, err) => !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500) && count < 2,
  });
}

/** The Today query, shared by the hook and the prefetch in OwnerGate (starts alongside /api/me instead of after it). */
export function todayQuery(api: ReturnType<typeof useApi>) {
  return { queryKey: habitKeys.today, queryFn: async () => (await api<TodayDto>("/api/today")).data };
}

export function useToday() {
  const api = useApi();
  return useQuery({
    ...todayQuery(api),
    refetchInterval: 30_000,
  });
}

export function useCreateHabit() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: HabitCreate) => (await api<HabitDetailDto>("/api/habits", { method: "POST", body: input })).data,
    onSuccess: (habit) => {
      qc.setQueryData(habitKeys.detail(habit.id), habit);
      invalidateHabitData(qc);
    },
  });
}

export function useUpdateHabit() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; patch: HabitUpdate }) => (await api<HabitDto>(`/api/habits/${input.id}`, { method: "PUT", body: input.patch })).data,
    onSuccess: () => invalidateHabitData(qc),
  });
}

/** Permanent deletion – the UI asks first; archiving is the reversible path. */
export function useDeleteHabit() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api<{ deleted: boolean; id: string }>(`/api/habits/${id}`, { method: "DELETE" })).data,
    onSuccess: (_r, id) => {
      qc.removeQueries({ queryKey: habitKeys.detail(id) });
      invalidateHabitData(qc);
      void qc.invalidateQueries({ queryKey: ["notes"] });
      void qc.invalidateQueries({ queryKey: ["plan"] });
      void qc.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
}

export function useAddRuleVersion() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; rule: HabitRule; effectiveFrom?: string }) =>
      (await api<{ ruleVersion: RuleVersionDto; habit: HabitDto }>(`/api/habits/${input.id}/rules`, { method: "POST", body: { rule: input.rule, effectiveFrom: input.effectiveFrom } }))
        .data,
    onSuccess: () => invalidateHabitData(qc),
  });
}

export interface CheckinInput extends CheckinCreate {
  /** Generated once per user action; a retry reuses it, so the server cannot create a duplicate. */
  clientEntryId: string;
}

export function newClientEntryId(): string {
  return crypto.randomUUID();
}

function toEngineEntry(c: CheckinDto): EngineEntry {
  return { id: c.id, entryType: c.entryType, localDate: c.localDate, value: c.value, isLate: c.isLate, deletedAt: c.deletedAt };
}

/** What the server will answer, as far as the client can know it before the answer arrives. */
function optimisticCheckin(vars: CheckinInput): CheckinDto {
  return { id: vars.clientEntryId, habitId: vars.habitId, clientEntryId: vars.clientEntryId, entryType: vars.entryType, localDate: vars.localDate, value: vars.value ?? null, note: vars.note ?? null, nextAction: null, recordedAt: new Date().toISOString(), isLate: false, editedAt: null, deletedAt: null };
}

interface CheckinSnapshot {
  today: TodayDto | undefined;
  detail: HabitDetailDto | undefined;
}

/** Applies a check-in to the cached Today item and habit detail using the engine's own period rules (D77). */
function applyCheckinToCaches(qc: QueryClient, habitId: string, mutate: (current: PeriodResult, rule: HabitRule, entries: CheckinDto[]) => { current: PeriodResult; entries: CheckinDto[] }): CheckinSnapshot {
  const today = qc.getQueryData<TodayDto>(habitKeys.today);
  const detail = qc.getQueryData<HabitDetailDto>(habitKeys.detail(habitId));
  if (today) {
    qc.setQueryData<TodayDto>(habitKeys.today, {
      ...today,
      items: today.items.map((item) => {
        if (item.habit.id !== habitId || !item.habit.rule || !item.habit.current) return item;
        const next = mutate(item.habit.current, item.habit.rule, item.entries);
        return { habit: { ...item.habit, current: next.current }, entries: next.entries };
      }),
    });
  }
  if (detail?.current) {
    const period = detail.current;
    const inPeriod = detail.entries.filter((e) => e.localDate >= period.start && e.localDate <= period.end);
    const next = mutate(period, detail.rule, inPeriod);
    const outside = detail.entries.filter((e) => !(e.localDate >= period.start && e.localDate <= period.end));
    qc.setQueryData<HabitDetailDto>(habitKeys.detail(habitId), { ...detail, current: next.current, entries: [...outside, ...next.entries] });
  }
  return { today, detail };
}

function restoreCaches(qc: QueryClient, habitId: string, snapshot: CheckinSnapshot | undefined) {
  if (!snapshot) return;
  if (snapshot.today) qc.setQueryData(habitKeys.today, snapshot.today);
  if (snapshot.detail) qc.setQueryData(habitKeys.detail(habitId), snapshot.detail);
}

/**
 * A check-in shows its state at once (optimistic, mirrored from the engine), the server's answer replaces it, and a
 * failure rolls it back with a visible "not synced". The toast offers five seconds of Undo (D77).
 */
export function useCheckin() {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async ({ clientEntryId, ...body }: CheckinInput) =>
      (await api<CheckinResultDto>(`/api/checkins/${clientEntryId}`, { method: "PUT", body })).data,
    onMutate: async (vars) => {
      await Promise.all([qc.cancelQueries({ queryKey: habitKeys.today }), qc.cancelQueries({ queryKey: habitKeys.detail(vars.habitId) })]);
      const entry: EngineEntry = { id: vars.clientEntryId, entryType: vars.entryType, localDate: vars.localDate, value: vars.value ?? null, isLate: false };
      return applyCheckinToCaches(qc, vars.habitId, (current, rule, entries) => {
        if (vars.localDate < current.start || vars.localDate > current.end) return { current, entries };
        return { current: applyEntryOptimistically(current, rule, entries.map(toEngineEntry), entry), entries: [...entries, optimisticCheckin(vars)] };
      });
    },
    onSuccess: (res, vars) => {
      clearSyncFailure(`checkin:${vars.clientEntryId}`);
      invalidateHabitData(qc);
      toast.show({
        message: "Checked in.",
        undo: async () => {
          await api(`/api/checkins/${res.checkin.id}`, { method: "DELETE", body: { reason: "undo" } });
          invalidateHabitData(qc);
        },
      });
    },
    onError: (err, vars, context) => {
      restoreCaches(qc, vars.habitId, context);
      reportSyncFailure(`checkin:${vars.clientEntryId}`, { kind: "not-synced", message: `Check-in not saved: ${describeError(err)}` });
    },
  });
}

export function useCorrectCheckin() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; patch: CheckinCorrection }) =>
      (await api<CheckinResultDto>(`/api/checkins/${input.id}/correction`, { method: "POST", body: input.patch })).data,
    onSuccess: () => invalidateHabitData(qc),
  });
}

/** Undo of a check-in; the period's state is recomputed at once and confirmed by the server. */
export function useDeleteCheckin() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; reason?: string; habitId?: string }) =>
      (await api<CheckinResultDto>(`/api/checkins/${input.id}`, { method: "DELETE", body: input.reason ? { reason: input.reason } : undefined })).data,
    onMutate: async (input) => {
      const today = qc.getQueryData<TodayDto>(habitKeys.today);
      const habitId = input.habitId ?? today?.items.find((i) => i.entries.some((e) => e.id === input.id))?.habit.id;
      if (!habitId) return undefined;
      await Promise.all([qc.cancelQueries({ queryKey: habitKeys.today }), qc.cancelQueries({ queryKey: habitKeys.detail(habitId) })]);
      const snapshot = applyCheckinToCaches(qc, habitId, (current, rule, entries) => ({
        current: removeEntryOptimistically(current, rule, entries.map(toEngineEntry), input.id),
        entries: entries.filter((e) => e.id !== input.id),
      }));
      return { habitId, snapshot };
    },
    onError: (_err, _input, context) => {
      if (context) restoreCaches(qc, context.habitId, context.snapshot);
    },
    onSettled: () => invalidateHabitData(qc),
  });
}

/** Completes a fresh check-in (the one question after a lapse) without creating a revision. */
export function useReflectCheckin() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; patch: CheckinReflection }) =>
      (await api<CheckinResultDto>(`/api/checkins/${input.id}/reflection`, { method: "POST", body: input.patch })).data,
    onSuccess: () => invalidateHabitData(qc),
  });
}

// ---- Urges and resets (phase 3) --------------------------------------------

export function useLogUrge() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { clientEntryId: string; habitId: string; localDate: string; note?: string | null }) =>
      (await api<{ urge: UrgeDto; created: boolean }>(`/api/urges/${input.clientEntryId}`, { method: "PUT", body: { habitId: input.habitId, localDate: input.localDate, note: input.note ?? null } })).data,
    onSuccess: (_r, vars) => {
      clearSyncFailure(`urge:${vars.clientEntryId}`);
      invalidateHabitData(qc);
    },
    onError: (err, vars) => reportSyncFailure(`urge:${vars.clientEntryId}`, { kind: "not-synced", message: `Urge not saved: ${describeError(err)}` }),
  });
}

export function useDeleteUrge() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api<{ urge: UrgeDto }>(`/api/urges/${id}`, { method: "DELETE" })).data,
    onSuccess: () => invalidateHabitData(qc),
  });
}

export function useStartReset() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { habitId: string; chosenAction?: string }) =>
      (await api<{ session: ResetSessionDto; created: boolean }>(`/api/habits/${input.habitId}/reset`, { method: "POST", body: input.chosenAction ? { chosenAction: input.chosenAction } : {} })).data,
    onSuccess: () => invalidateHabitData(qc),
  });
}

export function useEndReset() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; outcome: ResetOutcome; note?: string | null }) =>
      (await api<{ session: ResetSessionDto; urge: UrgeDto | null }>(`/api/resets/${input.id}/end`, { method: "POST", body: { outcome: input.outcome, note: input.note ?? null } })).data,
    onSuccess: () => invalidateHabitData(qc),
  });
}
