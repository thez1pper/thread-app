// Sync state shown in the shell. Derived from in-flight mutations plus recorded failures;
// nothing here is persisted – a reload clears it, which is exactly what the warning dialogs guard against.
import { useIsMutating } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

export type SyncState = "saving" | "synced" | "not-synced" | "conflict";

export interface SyncFailure {
  kind: "not-synced" | "conflict";
  message: string;
  retry?: () => void;
}

const failures = new Map<string, SyncFailure>();
const listeners = new Set<() => void>();
let snapshot: SyncFailure[] = [];

function emit() {
  snapshot = [...failures.values()];
  for (const l of listeners) l();
}

export function reportSyncFailure(key: string, failure: SyncFailure) {
  failures.set(key, failure);
  emit();
}

export function clearSyncFailure(key: string) {
  if (failures.delete(key)) emit();
}

/** Called on logout: nothing about the previous session may linger in memory. */
export function resetSyncState() {
  failures.clear();
  emit();
}

/** User dismissed the failure list (the underlying drafts stay where they are). */
export function clearAllSyncFailures() {
  failures.clear();
  emit();
}

export function currentSyncFailures(): SyncFailure[] {
  return [...failures.values()];
}

/** Editors with text that has not reached the server yet register here, so signing out can warn first. */
const dirty = new Set<string>();
export function markDirty(key: string, isDirty: boolean) {
  if (isDirty) dirty.add(key);
  else dirty.delete(key);
}
export function hasDirtyDrafts(): boolean {
  return dirty.size > 0;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useSyncFailures(): SyncFailure[] {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

export function useSyncState(): { state: SyncState; failures: SyncFailure[] } {
  const mutating = useIsMutating();
  const current = useSyncFailures();
  if (mutating > 0) return { state: "saving", failures: current };
  if (current.some((f) => f.kind === "conflict")) return { state: "conflict", failures: current };
  if (current.length > 0) return { state: "not-synced", failures: current };
  return { state: "synced", failures: current };
}
