import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { HabitStatsDto, ReviewDto, ReviewRecordDto, ReviewSave } from "@thread/core";
import { useApi } from "./hooks";

export const reviewKeys = {
  week: (week: string | null, includePrivate: boolean) => ["review", week ?? "current", includePrivate] as const,
  stats: (habitId: string, weeks: number) => ["habits", habitId, "stats", weeks] as const,
};

export function useReview(week: string | null, includePrivate: boolean) {
  const api = useApi();
  const qs = new URLSearchParams();
  if (week) qs.set("week", week);
  if (includePrivate) qs.set("includePrivate", "1");
  const q = qs.toString();
  return useQuery({
    queryKey: reviewKeys.week(week, includePrivate),
    queryFn: async () => (await api<ReviewDto>(`/api/review${q ? `?${q}` : ""}`)).data,
  });
}

export function useSaveReview() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { weekStart: string; patch: ReviewSave }) => (await api<ReviewRecordDto>(`/api/review/${input.weekStart}`, { method: "PUT", body: input.patch })).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["review"] }),
  });
}

export function useHabitStats(habitId: string | undefined, weeks = 12) {
  const api = useApi();
  return useQuery({
    queryKey: reviewKeys.stats(habitId ?? "none", weeks),
    queryFn: async () => (await api<HabitStatsDto>(`/api/habits/${habitId}/stats?weeks=${weeks}`)).data,
    enabled: Boolean(habitId),
  });
}
