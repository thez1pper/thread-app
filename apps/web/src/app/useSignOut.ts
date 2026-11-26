import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useNavigate } from "react-router";
import { resetSyncState } from "../api/sync";
import { useAuthClient } from "../auth/AuthContext";

/** Logout clears every piece of in-memory state before leaving the authenticated area. */
export function useSignOut() {
  const auth = useAuthClient();
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useCallback(async () => {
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
