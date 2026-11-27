import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Me, Note, NoteCreate, Settings, SettingsUpdate } from "@thread/core";
import { useCallback } from "react";
import { useAuthClient } from "../auth/AuthContext";
import { apiFetch, ApiRequestError, type RequestOptions } from "./client";
import { clearSyncFailure, reportSyncFailure } from "./sync";

export const queryKeys = {
  me: ["me"] as const,
  settings: ["settings"] as const,
  notes: ["notes"] as const,
  note: (id: string) => ["notes", id] as const,
};

/** Binds the current identity's token to every request. */
export function useApi() {
  const auth = useAuthClient();
  return useCallback(
    async <T>(path: string, opts: Omit<RequestOptions, "token"> = {}) => {
      const token = await auth.getToken();
      return apiFetch<T>(path, { ...opts, token });
    },
    [auth],
  );
}

export function describeError(err: unknown): string {
  if (err instanceof ApiRequestError) {
    if (err.isNetwork) return "Can't reach the server";
    if (err.status === 401) return "Session expired – sign in again";
    if (err.status === 403) return "This account is not the owner of this workspace";
    if (err.status === 409) return "Changed elsewhere";
    return err.message;
  }
  return "Something went wrong";
}

// ---- Me / settings -----------------------------------------------------------

export function useMe() {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => (await api<Me>("/api/me")).data,
    retry: (count, err) => !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500) && count < 2,
    staleTime: 60_000,
  });
}

export function useSettings() {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => (await api<Settings>("/api/settings")).data,
    refetchInterval: 30_000,
  });
}

export function useUpdateSettings() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { patch: SettingsUpdate; ifMatch: number }) =>
      (await api<Settings>("/api/settings", { method: "PUT", body: input.patch, ifMatch: input.ifMatch })).data,
    onSuccess: (settings) => {
      clearSyncFailure("settings");
      qc.setQueryData(queryKeys.settings, settings);
      void qc.invalidateQueries({ queryKey: queryKeys.me });
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.status === 409) {
        reportSyncFailure("settings", { kind: "conflict", message: "Settings changed on another device" });
      } else {
        reportSyncFailure("settings", { kind: "not-synced", message: describeError(err) });
      }
    },
  });
}

// ---- Notes -------------------------------------------------------------------

export function useNotes() {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.notes,
    queryFn: async () => (await api<{ notes: Note[] }>("/api/notes")).data.notes,
    refetchInterval: 30_000,
  });
}

export function useNote(id: string | undefined) {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.note(id ?? "none"),
    queryFn: async () => (await api<Note>(`/api/notes/${id}`)).data,
    enabled: Boolean(id),
    retry: (count, err) => !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500) && count < 2,
  });
}

export function useCreateNote() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: NoteCreate) => (await api<Note>("/api/notes", { method: "POST", body: input })).data,
    onSuccess: (note) => {
      qc.setQueryData(queryKeys.note(note.id), note);
      void qc.invalidateQueries({ queryKey: queryKeys.notes });
    },
  });
}

export interface SaveNoteInput {
  id: string;
  body: string;
  ifMatch: number;
}

export function useSaveNote() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaveNoteInput) =>
      (await api<Note>(`/api/notes/${input.id}`, { method: "PUT", body: { body: input.body }, ifMatch: input.ifMatch })).data,
    onSuccess: (note) => {
      qc.setQueryData(queryKeys.note(note.id), note);
      void qc.invalidateQueries({ queryKey: queryKeys.notes });
    },
  });
}

export function useDeleteNote() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api<Note>(`/api/notes/${id}`, { method: "DELETE" })).data,
    onSuccess: () => {
      // Only the list is refreshed. Removing the single-note query here would make a still-mounted editor
      // refetch the deleted note and flash "Not found" before it navigates away.
      void qc.invalidateQueries({ queryKey: queryKeys.notes });
    },
  });
}
