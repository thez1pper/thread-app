import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  CheckinCorrection,
  CheckinCreate,
  CheckinReflection,
  CheckinResultDto,
  HabitCreate,
  HabitDetailDto,
  HabitDto,
  HabitRule,
  HabitUpdate,
  ResetOutcome,
  ResetSessionDto,
  RuleVersionDto,
  TodayDto,
  UrgeDto,
} from "@thread/core";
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

export function useToday() {
  const api = useApi();
  return useQuery({
    queryKey: habitKeys.today,
    queryFn: async () => (await api<TodayDto>("/api/today")).data,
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

export function useCheckin() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ clientEntryId, ...body }: CheckinInput) =>
      (await api<CheckinResultDto>(`/api/checkins/${clientEntryId}`, { method: "PUT", body })).data,
    onSuccess: (_res, vars) => {
      clearSyncFailure(`checkin:${vars.clientEntryId}`);
      invalidateHabitData(qc);
    },
    onError: (err, vars) => {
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

export function useDeleteCheckin() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; reason?: string }) =>
      (await api<CheckinResultDto>(`/api/checkins/${input.id}`, { method: "DELETE", body: input.reason ? { reason: input.reason } : undefined })).data,
    onSuccess: () => invalidateHabitData(qc),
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
