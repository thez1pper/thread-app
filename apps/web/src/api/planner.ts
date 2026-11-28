import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { BlockCreate, BlockDto, BlockUpdate, DayPlanDto, DayPlanMain, Note, NoteConflict, PlanDayDto, PlanWeekDto, ProjectDto, ProjectUpdate, TaskCreate, TaskDto, TaskUpdate, TodayDto } from "@thread/core";
import { useToast } from "../design/components";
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

/** Snapshot of every cache a planner mutation may touch, for rollback. */
function snapshotPlanner(qc: QueryClient) {
  return { today: qc.getQueryData<TodayDto>(habitKeys.today), plans: qc.getQueriesData<PlanDayDto>({ queryKey: ["plan"] }) };
}

function restorePlanner(qc: QueryClient, snap: ReturnType<typeof snapshotPlanner> | undefined) {
  if (!snap) return;
  if (snap.today) qc.setQueryData(habitKeys.today, snap.today);
  for (const [key, data] of snap.plans) if (data) qc.setQueryData(key, data);
}

function findTask(snap: ReturnType<typeof snapshotPlanner>, id: string): TaskDto | undefined {
  return snap.today?.dueTasks.find((t) => t.id === id) ?? snap.plans.flatMap(([, d]) => d?.openTasks ?? []).find((t) => t.id === id) ?? snap.plans.flatMap(([, d]) => d?.doneTasks ?? []).find((t) => t.id === id);
}

/** Task updates show at once: a ticked task leaves the open lists before the server confirms it (D77). */
export function useUpdateTask() {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (input: { id: string; patch: TaskUpdate }) => (await api<TaskDto>(`/api/tasks/${input.id}`, { method: "PUT", body: input.patch })).data,
    onMutate: async (input) => {
      await Promise.all([qc.cancelQueries({ queryKey: habitKeys.today }), qc.cancelQueries({ queryKey: ["plan"] })]);
      const snap = snapshotPlanner(qc);
      const before = findTask(snap, input.id);
      const leavesOpen = input.patch.status !== undefined && input.patch.status !== "open";
      const apply = (t: TaskDto): TaskDto => ({ ...t, ...input.patch, status: input.patch.status ?? t.status, dueDate: input.patch.dueDate === undefined ? t.dueDate : input.patch.dueDate });
      if (snap.today) {
        const today = snap.today;
        qc.setQueryData<TodayDto>(habitKeys.today, { ...today, dueTasks: today.dueTasks.map(apply).filter((t) => t.id !== input.id || (!leavesOpen && t.dueDate !== null && t.dueDate <= today.date)) });
      }
      for (const [key, data] of snap.plans) {
        if (!data) continue;
        qc.setQueryData<PlanDayDto>(key, { ...data, openTasks: data.openTasks.map(apply).filter((t) => t.id !== input.id || !leavesOpen) });
      }
      return { snap, before };
    },
    onSuccess: (_task, input, context) => {
      invalidatePlanner(qc);
      const before = context?.before;
      const revert = async (patch: TaskUpdate) => {
        await api(`/api/tasks/${input.id}`, { method: "PUT", body: patch });
        invalidatePlanner(qc);
      };
      if (input.patch.status === "done") toast.show({ message: "Task done.", undo: () => revert({ status: "open" }) });
      else if (input.patch.status === "dropped") toast.show({ message: "Task dropped.", undo: () => revert({ status: "open" }) });
      else if (input.patch.dueDate !== undefined && before) toast.show({ message: input.patch.dueDate ? "Due date moved." : "Due date cleared.", undo: () => revert({ dueDate: before.dueDate }) });
    },
    onError: (_err, _input, context) => restorePlanner(qc, context?.snap),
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

/** Block status changes show at once; a status change can be undone from the toast for five seconds (D77). */
export function useUpdateBlock() {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (input: { id: string; patch: BlockUpdate }) => (await api<BlockDto>(`/api/plan/blocks/${input.id}`, { method: "PUT", body: input.patch })).data,
    onMutate: async (input) => {
      await Promise.all([qc.cancelQueries({ queryKey: habitKeys.today }), qc.cancelQueries({ queryKey: ["plan"] })]);
      const snap = snapshotPlanner(qc);
      const before = snap.today?.blocks.find((b) => b.id === input.id) ?? snap.plans.flatMap(([, d]) => d?.blocks ?? []).find((b) => b.id === input.id);
      const apply = (b: BlockDto): BlockDto => (b.id === input.id ? { ...b, ...input.patch, status: input.patch.status ?? b.status } : b);
      if (snap.today) {
        const blocks = snap.today.blocks.map(apply);
        qc.setQueryData<TodayDto>(habitKeys.today, { ...snap.today, blocks, blocksLeft: blocks.filter((b) => b.status === "planned" || b.status === "started").length });
      }
      for (const [key, data] of snap.plans) if (data) qc.setQueryData<PlanDayDto>(key, { ...data, blocks: data.blocks.map(apply) });
      return { snap, before };
    },
    onSuccess: (_block, input, context) => {
      invalidatePlanner(qc);
      const previous = context?.before?.status;
      const status = input.patch.status;
      if (!status || !previous || status === previous) return;
      const label = status === "started" ? "Block started." : status === "done" ? "Block done." : status === "skipped" ? "Block skipped." : "Block reopened.";
      toast.show({
        message: label,
        undo: async () => {
          await api(`/api/plan/blocks/${input.id}`, { method: "PUT", body: { status: previous } });
          invalidatePlanner(qc);
        },
      });
    },
    onError: (_err, _input, context) => restorePlanner(qc, context?.snap),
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
  const toast = useToast();
  return useMutation({
    mutationFn: async (input: { date: string; action: "complete" | "reopen" | "clear" }) =>
      input.action === "clear"
        ? (await api<DayPlanDto>(`/api/plan/${input.date}/main`, { method: "DELETE" })).data
        : (await api<DayPlanDto>(`/api/plan/${input.date}/main/${input.action}`, { method: "POST", body: {} })).data,
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: habitKeys.today });
      const snap = snapshotPlanner(qc);
      if (snap.today?.mainCommitment && input.action !== "clear") {
        qc.setQueryData<TodayDto>(habitKeys.today, { ...snap.today, mainCommitment: { ...snap.today.mainCommitment, completedAt: input.action === "complete" ? new Date().toISOString() : null } });
      }
      return { snap };
    },
    onSuccess: (_dto, input) => {
      invalidatePlanner(qc);
      if (input.action === "complete") {
        toast.show({
          message: "Main commitment done.",
          undo: async () => {
            await api(`/api/plan/${input.date}/main/reopen`, { method: "POST", body: {} });
            invalidatePlanner(qc);
          },
        });
      }
    },
    onError: (_err, _input, context) => restorePlanner(qc, context?.snap),
  });
}

/** Close the day / reopen it. Closing records nothing about habits, tasks or blocks. */
export function useDayAction() {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (input: { date: string; action: "close" | "reopen" }) => (await api<DayPlanDto>(`/api/plan/${input.date}/${input.action}`, { method: "POST", body: {} })).data,
    onSuccess: (_dto, input) => {
      invalidatePlanner(qc);
      if (input.action === "close") {
        toast.show({
          message: "Day closed.",
          undo: async () => {
            await api(`/api/plan/${input.date}/reopen`, { method: "POST", body: {} });
            invalidatePlanner(qc);
          },
        });
      }
    },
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
