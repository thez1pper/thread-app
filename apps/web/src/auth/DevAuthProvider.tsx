// Development identity provider. Only reachable when the bundle was built in development mode AND
// VITE_AUTH_MODE=dev (see main.tsx); production builds do not contain this module at all.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { API_BASE } from "../api/client";
import { Banner, Button } from "../design/components";
import { AuthContext, type AuthClient } from "./AuthContext";

interface DevSession {
  token: string;
  expiresAt: number;
  user: "owner" | "guest";
}

async function fetchDevToken(user: "owner" | "guest"): Promise<DevSession> {
  const res = await fetch(`${API_BASE}/dev/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ user }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`dev token request failed (${res.status})`);
  const json = (await res.json()) as { token: string; expiresAt: string };
  return { token: json.token, expiresAt: Date.parse(json.expiresAt), user };
}

export function DevAuthProvider({ children }: { children: ReactNode }) {
  // The token lives in a ref (read from async callbacks); React state only mirrors what the UI needs.
  const sessionRef = useRef<DevSession | null>(null);
  const [view, setView] = useState<{ signedIn: boolean; label?: string }>({ signedIn: false });

  const apply = useCallback((s: DevSession | null) => {
    sessionRef.current = s;
    setView(s ? { signedIn: true, label: `dev ${s.user}` } : { signedIn: false });
  }, []);

  const signInAs = useCallback(async (user: "owner" | "guest") => apply(await fetchDevToken(user)), [apply]);

  // Measurement runs (Lighthouse) and the screenshot harness can skip the sign-in click: a device-local flag, read once.
  useEffect(() => {
    const auto = localStorage.getItem("thread.dev.autoSignIn");
    if (auto !== "owner" && auto !== "guest") return;
    const id = setTimeout(() => void signInAs(auto).catch(() => undefined), 0);
    return () => clearTimeout(id);
  }, [signInAs]);

  const getToken = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) return null;
    if (current.expiresAt - Date.now() > 60_000) return current.token;
    const refreshed = await fetchDevToken(current.user);
    apply(refreshed);
    return refreshed.token;
  }, [apply]);

  const signOut = useCallback(async () => apply(null), [apply]);

  const client = useMemo<AuthClient>(
    () => ({
      mode: "dev",
      status: view.signedIn ? "signed-in" : "signed-out",
      getToken,
      signOut,
      signInAs,
      userLabel: view.label,
    }),
    [view, getToken, signOut, signInAs],
  );

  return (
    <AuthContext.Provider value={client}>
      <div className="dev-banner">DEV MODE · local identity provider · not for production</div>
      {children}
    </AuthContext.Provider>
  );
}

export function DevSignIn({ signInAs }: { signInAs: (user: "owner" | "guest") => Promise<void> }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (user: "owner" | "guest") => {
    setBusy(true);
    setError(null);
    try {
      await signInAs(user);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // The guest identity (valid sign-in, not an owner) stays available to the tests via /dev/token; the page offers the owner only.
  return (
    <div className="stack">
      <Button variant="primary" block disabled={busy} onClick={() => void go("owner")}>
        Sign in as the owner
      </Button>
      {error ? <Banner tone="danger">{error}</Banner> : null}
    </div>
  );
}
