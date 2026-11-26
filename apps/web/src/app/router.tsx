import { createBrowserRouter, Navigate, type RouteObject } from "react-router";
import { HabitDetailPage } from "../features/habits/HabitDetailPage";
import { HabitsPage } from "../features/habits/HabitsPage";
import { NewHabitPage } from "../features/habits/NewHabitPage";
import { NotebookPage } from "../features/notes/NotebookPage";
import { PlanPage } from "../features/plan/PlanPage";
import { ReviewPage } from "../features/review/ReviewPage";
import { SearchPage } from "../features/search/SearchPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { TodayPage } from "../features/today/TodayPage";
import { AppShell } from "./AppShell";
import { AuthGate } from "./AuthGate";
import { OwnerGate } from "./OwnerGate";
import { SignInPage } from "./pages/SignInPage";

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
      { path: "today", element: <TodayPage /> },
      { path: "habits", element: <HabitsPage /> },
      { path: "habits/new", element: <NewHabitPage /> },
      { path: "habits/:id", element: <HabitDetailPage /> },
      { path: "notebook", element: <NotebookPage /> },
      { path: "notebook/:id", element: <NotebookPage /> },
      { path: "plan", element: <PlanPage /> },
      { path: "review", element: <ReviewPage /> },
      { path: "search", element: <SearchPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <Navigate to="/today" replace /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
