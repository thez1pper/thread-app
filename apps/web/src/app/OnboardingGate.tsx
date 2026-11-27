import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useHabits } from "../api/habits";
import { useMeContext } from "./OwnerGate";

/** A brand-new workspace (no habits, introduction not finished) starts with the welcome flow instead of an empty Today. */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const me = useMeContext();
  const habits = useHabits();
  if (me.settings.onboardingDoneAt !== null) return <>{children}</>;
  if (habits.isPending) {
    return (
      <div className="muted" role="status">
        Loading…
      </div>
    );
  }
  if (habits.data && habits.data.length === 0) return <Navigate to="/welcome" replace />;
  return <>{children}</>;
}
