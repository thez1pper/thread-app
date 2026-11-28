import { lazy, useEffect } from "react";
import { createBrowserRouter, Navigate, type RouteObject } from "react-router";
import { openPalette } from "./palette-store";
import { HabitsPage } from "../features/habits/HabitsPage";
import { NotebookPage } from "../features/notes/NotebookPage";
import { PlanPage } from "../features/plan/PlanPage";
import { TodayPage } from "../features/today/TodayPage";
import { AppShell } from "./AppShell";
import { AuthGate } from "./AuthGate";
import { OnboardingGate } from "./OnboardingGate";
import { OwnerGate } from "./OwnerGate";
import { SignInPage } from "./pages/SignInPage";

// The four destinations load with the shell; everything else arrives on first use.
const WelcomePage = lazy(() => import("../features/onboarding/WelcomePage").then((m) => ({ default: m.WelcomePage })));
const HabitDetailPage = lazy(() => import("../features/habits/HabitDetailPage").then((m) => ({ default: m.HabitDetailPage })));
const NewHabitPage = lazy(() => import("../features/habits/NewHabitPage").then((m) => ({ default: m.NewHabitPage })));
const ReviewPage = lazy(() => import("../features/review/ReviewPage").then((m) => ({ default: m.ReviewPage })));
const SettingsPage = lazy(() => import("../features/settings/SettingsPage").then((m) => ({ default: m.SettingsPage })));

/** The old search route opens the command palette instead (search, navigation and actions live there now). */
function SearchRedirect() {
  useEffect(() => {
    openPalette();
  }, []);
  return <Navigate to="/today" replace />;
}

export const routes: RouteObject[] = [
  { path: "/sign-in/*", element: <SignInPage /> },
  {
    path: "/",
    element: (
      <AuthGate>
        <OwnerGate>
          <AppShell />
        </OwnerGate>
      </AuthGate>
    ),
    children: [
      { index: true, element: <Navigate to="/today" replace /> },
      {
        path: "today",
        element: (
          <OnboardingGate>
            <TodayPage />
          </OnboardingGate>
        ),
      },
      { path: "welcome", element: <WelcomePage /> },
      { path: "habits", element: <HabitsPage /> },
      { path: "habits/new", element: <NewHabitPage /> },
      { path: "habits/:id", element: <HabitDetailPage /> },
      { path: "notebook", element: <NotebookPage /> },
      { path: "notebook/:id", element: <NotebookPage /> },
      { path: "plan", element: <PlanPage /> },
      { path: "review", element: <ReviewPage /> },
      { path: "search", element: <SearchRedirect /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <Navigate to="/today" replace /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
