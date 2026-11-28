import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { BlockCreate, BlockDto, BlockUpdate, DayPlanDto, DayPlanMain, Note, NoteConflict, PlanDayDto, PlanWeekDto, ProjectDto, ProjectUpdate, TaskCreate, TaskDto, TaskUpdate } from "@thread/core";
import { habitKeys } from "./habits";
import { queryKeys, useApi } from "./hooks";

export const planKeys = {
  day: (date: string) => ["plan", date] as const,
  projects: ["projects"] as const,
  tasks: (filter: string) => ["tasks", filter] as const,
  conflicts: (noteId: string) => ["notes", noteId, "conflicts"] as const,
};

function invalidatePlanner(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: ["plan"] });
  void qc.invalidateQueries({ queryKey: planKeys.projects });
  void qc.invalidateQueries({ queryKey: ["tasks"] });
  void qc.invalidateQueries({ queryKey: habitKeys.today });
}

export function usePlan(date: string) {
  const api = useApi();
  return useQuery({
    queryKey: planKeys.day(date),
    queryFn: async () => (await api<PlanDayDto>(`/api/plan?date=${date}`)).data,
    refetchInterval: 30_000,
  });
}

/** Week overview around a date; the server picks the week by the planning week start. */
export function useWeek(date: string) {
  const api = useApi();
  return useQuery({
    queryKey: ["plan", "week", date],
    queryFn: async () => (await api<PlanWeekDto>(`/api/plan/week?date=${date}`)).data,
    refetchInterval: 30_000,
    // Tapping a day must not blank the strip while the (usually identical) week reloads.
    placeholderData: keepPreviousData,
  });
}

export function useProjects() {
  const api = useApi();
  return useQuery({ queryKey: planKeys.projects, queryFn: async () => (await api<{ projects: ProjectDto[] }>("/api/projects")).data.projects });
}

export function useTasks(filter: { status?: "open" | "done" | "dropped"; projectId?: string } = {}) {
  const api = useApi();
  const qs = new URLSearchParams();
  if (filter.status) qs.set("status", filter.status);
  if (filter.projectId) qs.set("projectId", filter.projectId);
  const key = qs.toString();
  return useQuery({ queryKey: planKeys.tasks(key), queryFn: async () => (await api<{ tasks: TaskDto[] }>(`/api/tasks${key ? `?${key}` : ""}`)).data.tasks });
}

export function useCreateProject() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (name: string) => (await api<ProjectDto>("/api/projects", { method: "POST", body: { name } })).data, onSuccess: () => invalidatePlanner(qc) });
}

export function useUpdateProject() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; patch: ProjectUpdate }) => (await api<ProjectDto>(`/api/projects/${input.id}`, { method: "PUT", body: input.patch })).data,
    onSuccess: () => invalidatePlanner(qc),
  });
}

export function useCreateTask() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: TaskCreate) => (await api<TaskDto>("/api/tasks", { method: "POST", body: input })).data,
    onSuccess: () => {
      invalidatePlanner(qc);
      void qc.invalidateQueries({ queryKey: queryKeys.notes });
    },
  });
}

export function useUpdateTask() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; patch: TaskUpdate }) => (await api<TaskDto>(`/api/tasks/${input.id}`, { method: "PUT", body: input.patch })).data,
    onSuccess: () => invalidatePlanner(qc),
  });
}

export function useDeleteTask() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (id: string) => (await api<TaskDto>(`/api/tasks/${id}`, { method: "DELETE" })).data, onSuccess: () => invalidatePlanner(qc) });
}

export function useCreateBlock() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (input: BlockCreate) => (await api<BlockDto>("/api/plan/blocks", { method: "POST", body: input })).data, onSuccess: () => invalidatePlanner(qc) });
}

/** Copy another day's blocks to a day as planned blocks (skipped ones and duplicates are left out server-side). */
export function useCopyBlocks() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { from: string; to: string }) => (await api<{ created: BlockDto[] }>("/api/plan/blocks/copy", { method: "POST", body: input })).data,
    onSuccess: () => invalidatePlanner(qc),
  });
}

export function useUpdateBlock() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; patch: BlockUpdate }) => (await api<BlockDto>(`/api/plan/blocks/${input.id}`, { method: "PUT", body: input.patch })).data,
    onSuccess: () => invalidatePlanner(qc),
  });
}

export function useDeleteBlock() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({ mutationFn: async (id: string) => (await api<BlockDto>(`/api/plan/blocks/${id}`, { method: "DELETE" })).data, onSuccess: () => invalidatePlanner(qc) });
}

export function useSetMain() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { date: string; main: DayPlanMain }) => (await api<DayPlanDto>(`/api/plan/${input.date}/main`, { method: "PUT", body: input.main })).data,
    onSuccess: () => invalidatePlanner(qc),
  });
}

export function useMainAction() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { date: string; action: "complete" | "reopen" | "clear" }) =>
      input.action === "clear"
        ? (await api<DayPlanDto>(`/api/plan/${input.date}/main`, { method: "DELETE" })).data
        : (await api<DayPlanDto>(`/api/plan/${input.date}/main/${input.action}`, { method: "POST", body: {} })).data,
    onSuccess: () => invalidatePlanner(qc),
  });
}

/** Close the day / reopen it. Closing records nothing about habits, tasks or blocks. */
export function useDayAction() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { date: string; action: "close" | "reopen" }) => (await api<DayPlanDto>(`/api/plan/${input.date}/${input.action}`, { method: "POST", body: {} })).data,
    onSuccess: () => invalidatePlanner(qc),
  });
}

/** Morning pass: flag the one rule that will be hard today (null clears it). */
export function useSetHardHabit() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { date: string; habitId: string | null }) => (await api<DayPlanDto>(`/api/plan/${input.date}/hard-habit`, { method: "PUT", body: { habitId: input.habitId } })).data,
    onSuccess: () => invalidatePlanner(qc),
  });
}

// ---- Notes: conflicts, links, journal -------------------------------------------

export function useNoteConflicts(noteId: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: planKeys.conflicts(noteId ?? "none"),
    queryFn: async () => (await api<{ conflicts: NoteConflict[] }>(`/api/notes/${noteId}/conflicts`)).data.conflicts,
    enabled: Boolean(noteId),
  });
}

export function useResolveConflict() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { noteId: string; conflictId: string; action: "keep_current" | "restore_conflict" }) =>
      (await api<{ note: Note }>(`/api/notes/${input.noteId}/conflicts/${input.conflictId}/resolve`, { method: "POST", body: { action: input.action } })).data,
    onSuccess: (res, vars) => {
      qc.setQueryData(queryKeys.note(vars.noteId), res.note);
      void qc.invalidateQueries({ queryKey: planKeys.conflicts(vars.noteId) });
      void qc.invalidateQueries({ queryKey: queryKeys.notes });
    },
  });
}

export function useNoteMeta() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { noteId: string; patch: { habitId?: string | null; dayDate?: string | null } }) =>
      (await api<Note>(`/api/notes/${input.noteId}/meta`, { method: "PUT", body: input.patch })).data,
    onSuccess: (note) => {
      qc.setQueryData(queryKeys.note(note.id), note);
      void qc.invalidateQueries({ queryKey: queryKeys.notes });
    },
  });
}

export function useOpenDayNote() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (date: string) => (await api<Note>(`/api/notes/day/${date}`)).data,
    onSuccess: (note) => {
      qc.setQueryData(queryKeys.note(note.id), note);
      void qc.invalidateQueries({ queryKey: queryKeys.notes });
      void qc.invalidateQueries({ queryKey: habitKeys.today });
    },
  });
}
