import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ExportDocument, ImportDocument, ImportSummary } from "@thread/core";
import { useAuthClient } from "../auth/AuthContext";
import { API_BASE, apiFetch, ApiRequestError } from "./client";
import { useApi } from "./hooks";

/** Downloads a file through fetch (bearer auth), never via a plain link (tokens are not cookies). */
async function download(path: string, token: string | null, filename: string, accept: string) {
  const headers: Record<string, string> = { accept };
  if (token) {
    headers.authorization = `Bearer ${token}`;
    headers["x-auth-token"] = token;
  }
  const res = await fetch(`${API_BASE}${path}`, { headers, cache: "no-store", credentials: "omit" });
  if (!res.ok) throw new ApiRequestError(res.status, "http_error", null, `Download failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function useDownloadExport() {
  const auth = useAuthClient();
  return useMutation({
    mutationFn: async (kind: "json" | "markdown") => {
      const token = await auth.getToken();
      const day = new Date().toISOString().slice(0, 10);
      if (kind === "json") return download("/api/export", token, `thread-export-${day}.json`, "application/json");
      return download("/api/export/notes.md", token, `thread-notes-${day}.md`, "text/markdown");
    },
  });
}

export function useImportBackup() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { document: ImportDocument | ExportDocument; mode: "merge" | "replace"; dryRun: boolean }) =>
      (await api<ImportSummary>("/api/import", { method: "POST", body: input })).data,
    onSuccess: (summary) => {
      if (!summary.dryRun) qc.clear();
    },
  });
}

export function useDeleteAllData() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api<{ deleted: Record<string, number> }>("/api/account/data", { method: "DELETE" })).data,
    onSuccess: () => qc.clear(),
  });
}

export function useDeleteAccount() {
  const auth = useAuthClient();
  return useMutation({
    mutationFn: async () => {
      const token = await auth.getToken();
      return (await apiFetch<{ deleted: Record<string, number>; identityDeleted: boolean; identityWarning: string | null }>("/api/account", { method: "DELETE", body: { confirm: "DELETE" }, token })).data;
    },
  });
}
