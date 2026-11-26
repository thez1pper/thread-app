import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { PauseCreate, PauseDto } from "@thread/core";
import { habitKeys } from "./habits";
import { useApi } from "./hooks";

function invalidate(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: habitKeys.all });
  void qc.invalidateQueries({ queryKey: habitKeys.today });
  void qc.invalidateQueries({ queryKey: ["review"] });
}

export function useCreatePause() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { habitId: string } & PauseCreate) =>
      (await api<PauseDto>(`/api/habits/${input.habitId}/pauses`, { method: "POST", body: { from: input.from, to: input.to, reason: input.reason ?? null } })).data,
    onSuccess: () => invalidate(qc),
  });
}

export function useUpdatePause() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; to: string }) => (await api<PauseDto>(`/api/pauses/${input.id}`, { method: "PUT", body: { to: input.to } })).data,
    onSuccess: () => invalidate(qc),
  });
}

export function useDeletePause() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api<{ pause: PauseDto }>(`/api/pauses/${id}`, { method: "DELETE" })).data,
    onSuccess: () => invalidate(qc),
  });
}
