import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { useAuthClient } from "../auth/AuthContext";

/** Signed-out users only ever see the sign-in route. */
export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuthClient();
  const location = useLocation();
  if (auth.status === "loading") {
    return (
      <div className="auth-wrap">
        <div className="muted" role="status">
          Loading…
        </div>
      </div>
    );
  }
  if (auth.status === "signed-out") {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}
