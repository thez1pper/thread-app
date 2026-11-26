import { createBrowserRouter, Navigate, type RouteObject } from "react-router";
import { NotebookPage } from "../features/notes/NotebookPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { AppShell } from "./AppShell";
import { AuthGate } from "./AuthGate";
import { OwnerGate } from "./OwnerGate";
import { HabitsPage, PlanPage, TodayPage } from "./pages/Placeholders";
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
      { path: "notebook", element: <NotebookPage /> },
      { path: "notebook/:id", element: <NotebookPage /> },
      { path: "plan", element: <PlanPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "*", element: <Navigate to="/today" replace /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
