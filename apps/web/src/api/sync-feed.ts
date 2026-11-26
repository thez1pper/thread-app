// Cross-device freshness: poll the change feed and invalidate only what changed.
import { useQueryClient } from "@tanstack/react-query";
import type { SyncDto } from "@thread/core";
import { useEffect, useRef } from "react";
import { habitKeys } from "./habits";
import { queryKeys, useApi } from "./hooks";

const INTERVAL_MS = 20_000;

export function useSyncFeed(enabled = true) {
  const api = useApi();
  const qc = useQueryClient();
  const cursor = useRef<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const tick = async () => {
      if (busy.current || document.visibilityState === "hidden") return;
      busy.current = true;
      try {
        const since = cursor.current;
        const { data } = await api<SyncDto>(`/api/sync${since ? `?since=${encodeURIComponent(since)}` : ""}`);
        if (cancelled) return;
        cursor.current = data.serverTime;
        if (!since) return; // first call only establishes the cursor
        const ch = data.changes;
        let any = false;
        if (ch.notes?.length) {
          any = true;
          void qc.invalidateQueries({ queryKey: queryKeys.notes });
          for (const id of ch.notes) void qc.invalidateQueries({ queryKey: queryKeys.note(id) });
        }
        if (ch.habits?.length || ch.checkins?.length) {
          any = true;
          void qc.invalidateQueries({ queryKey: habitKeys.all });
        }
        if (ch.tasks?.length || ch.blocks?.length || ch.dayPlans?.length || ch.projects?.length) {
          any = true;
          void qc.invalidateQueries({ queryKey: ["plan"] });
          void qc.invalidateQueries({ queryKey: ["tasks"] });
          void qc.invalidateQueries({ queryKey: ["projects"] });
        }
        if (ch.settings?.length) {
          any = true;
          void qc.invalidateQueries({ queryKey: queryKeys.settings });
          void qc.invalidateQueries({ queryKey: queryKeys.me });
        }
        if (any) void qc.invalidateQueries({ queryKey: habitKeys.today });
      } catch {
        /* transient; the next tick retries */
      } finally {
        busy.current = false;
      }
    };

    void tick();
    const id = setInterval(() => void tick(), INTERVAL_MS);
    const onFocus = () => void tick();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      cancelled = true;
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [api, qc, enabled]);
}
