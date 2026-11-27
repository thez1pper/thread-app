import { useSyncExternalStore } from "react";

// A new service worker was installed while this page was open: the next reload serves the new version.
let available = false;
const listeners = new Set<() => void>();

export function setUpdateAvailable() {
  available = true;
  for (const l of listeners) l();
}

export function useUpdateAvailable(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => available,
    () => false,
  );
}

/** Test helper. */
export function resetUpdateStore() {
  available = false;
  for (const l of listeners) l();
}
