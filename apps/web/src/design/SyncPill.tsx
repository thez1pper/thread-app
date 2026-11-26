import type { SyncState } from "../api/sync";

export const SYNC_LABEL: Record<SyncState, string> = {
  saving: "Saving…",
  synced: "Synced",
  "not-synced": "Not synced",
  conflict: "Conflict",
};

/** Colour is never the only signal: the label always names the state. */
export function SyncPill({ state, title }: { state: SyncState; title?: string }) {
  return (
    <span className={`sync-pill sync-${state}`} role="status" aria-live="polite" title={title}>
      {SYNC_LABEL[state]}
    </span>
  );
}
