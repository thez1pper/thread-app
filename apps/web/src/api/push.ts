import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PushStatusDto, PushSubscriptionDto } from "@thread/core";
import { useApi } from "./hooks";

const statusKey = ["push", "status"] as const;

export function usePushStatus() {
  const api = useApi();
  return useQuery({ queryKey: statusKey, queryFn: async () => (await api<PushStatusDto>("/api/push/status")).data });
}

export function useSetReminder() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (minute: number | null) => (await api<{ reminder: { minute: number } | null }>("/api/push/reminder", { method: "PUT", body: { minute } })).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: statusKey }),
  });
}

export function useSubscribePush() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { endpoint: string; keys: { p256dh: string; auth: string }; label: string | null }) =>
      (await api<PushSubscriptionDto>("/api/push/subscriptions", { method: "POST", body: input })).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: statusKey }),
  });
}

export function useUnsubscribePush() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api<{ deleted: boolean }>(`/api/push/subscriptions/${id}`, { method: "DELETE" })).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: statusKey }),
  });
}

export function useTestPush() {
  const api = useApi();
  return useMutation({ mutationFn: async () => (await api<{ sent: number; removed: number }>("/api/push/test", { method: "POST", body: {} })).data });
}

/** VAPID public key (base64url) → the Uint8Array the Push API expects. */
export function applicationServerKey(base64url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64url.length % 4)) % 4);
  const base64 = (base64url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** A short, non-identifying device label for the owner's own list. */
export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "Browser";
  return `${os} · ${browser}`;
}
