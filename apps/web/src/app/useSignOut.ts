import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useNavigate } from "react-router";
import { currentSyncFailures, hasDirtyDrafts, resetSyncState } from "../api/sync";
import { useAuthClient } from "../auth/AuthContext";

/**
 * Logout clears every piece of in-memory state before leaving the authenticated area.
 * Text that has not reached the server would go with it, so the user is asked first.
 */
export function useSignOut() {
  const auth = useAuthClient();
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useCallback(async () => {
    const unsaved = currentSyncFailures().length > 0 || hasDirtyDrafts();
    if (unsaved && !window.confirm("Some changes have not reached the server yet. Signing out discards them. Sign out anyway?")) return;
    qc.clear();
    resetSyncState();
    try {
      await auth.signOut();
    } finally {
      qc.clear();
      void navigate("/sign-in", { replace: true });
    }
  }, [auth, qc, navigate]);
}
