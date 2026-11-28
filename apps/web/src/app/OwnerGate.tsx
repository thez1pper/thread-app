import { useQueryClient } from "@tanstack/react-query";
import type { Me } from "@thread/core";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { ApiRequestError } from "../api/client";
import { todayQuery } from "../api/habits";
import { useApi, useMe } from "../api/hooks";
import { Button, Card } from "../design/components";
import { useSignOut } from "./useSignOut";

const MeContext = createContext<Me | null>(null);

export function useMeContext(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMeContext outside OwnerGate");
  return me;
}

/** The server decides who the owner is; this gate only renders what it was told. */
export function OwnerGate({ children }: { children: ReactNode }) {
  const me = useMe();
  const signOut = useSignOut();
  const qc = useQueryClient();
  const api = useApi();
  // Today is the first screen almost every time: fetch it in parallel with /api/me rather than one round trip later.
  useEffect(() => {
    void qc.prefetchQuery(todayQuery(api));
  }, [qc, api]);

  if (me.isPending) {
    return (
      <div className="auth-wrap">
        <div className="muted" role="status">
          Checking your workspace…
        </div>
      </div>
    );
  }

  if (me.isError) {
    const err = me.error;
    const status = err instanceof ApiRequestError ? err.status : 0;
    if (status === 403) {
      return (
        <div className="auth-wrap">
          <Card className="auth-card">
            <h1>Not your workspace</h1>
            <p>This account isn't the owner of this workspace. Sign out and use the invited account.</p>
            <Button variant="primary" block onClick={() => void signOut()}>
              Sign out
            </Button>
          </Card>
        </div>
      );
    }
    if (status === 401) {
      const detail = err instanceof ApiRequestError && err.body?.message ? String(err.body.message) : null;
      return (
        <div className="auth-wrap">
          <Card className="auth-card">
            <h1>Not signed in</h1>
            <p>
              The server rejected the session{detail ? ` (${detail})` : ""}. Sign in again to continue.
              {err instanceof ApiRequestError && err.body?.requestId ? ` Request ${String(err.body.requestId).slice(0, 8)}.` : ""}
            </p>
            <Button variant="primary" block onClick={() => void signOut()}>
              Sign in again
            </Button>
          </Card>
        </div>
      );
    }
    return (
      <div className="auth-wrap">
        <Card className="auth-card">
          <h1>Can't reach the server</h1>
          <p>{err instanceof ApiRequestError && !err.isNetwork ? err.message : "Check your connection and try again."}</p>
          <div className="row wrap">
            <Button variant="primary" onClick={() => void me.refetch()}>
              Retry
            </Button>
            <Button variant="ghost" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return <MeContext.Provider value={me.data}>{children}</MeContext.Provider>;
}
