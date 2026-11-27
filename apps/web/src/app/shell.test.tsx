import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reportSyncFailure, resetSyncState, useSyncFailures } from "../api/sync";
import { AuthContext, type AuthClient } from "../auth/AuthContext";
import { APP_TITLE, AppShell } from "./AppShell";
import { resetUpdateStore, setUpdateAvailable } from "./update-store";
import { useSignOut } from "./useSignOut";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

afterEach(() => {
  resetSyncState();
  resetUpdateStore();
  vi.unstubAllGlobals();
});

describe("AppShell", () => {
  it("keeps the document title constant across routes", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{\"notes\":[]}", { status: 200, headers: { "content-type": "application/json" } })));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: <AppShell />,
          children: [
            { path: "today", element: <h2>Today page</h2> },
            { path: "notebook", element: <h2>Notebook page</h2> },
          ],
        },
      ],
      { initialEntries: ["/today"] },
    );
    render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Today page")).toBeInTheDocument();
    expect(document.title).toBe(APP_TITLE);
    await act(async () => {
      await router.navigate("/notebook");
    });
    expect(await screen.findByText("Notebook page")).toBeInTheDocument();
    expect(document.title).toBe(APP_TITLE);
    expect(document.title).not.toMatch(/notebook/i);
  });

  it("offers a reload when a new version was installed behind the page, and moves focus to the content on navigation", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"notes":[]}', { status: 200, headers: { "content-type": "application/json" } })));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter([{ path: "/", element: <AppShell />, children: [{ path: "today", element: <h2>Today page</h2> }, { path: "plan", element: <h2>Plan page</h2> }] }], { initialEntries: ["/today"] });
    render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Today page")).toBeInTheDocument();
    expect(screen.queryByTestId("update-banner")).not.toBeInTheDocument();
    await act(async () => {
      setUpdateAvailable();
    });
    expect(screen.getByTestId("update-banner")).toHaveTextContent("A new version of Thread is ready");
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    await act(async () => {
      await router.navigate("/plan");
    });
    expect(await screen.findByText("Plan page")).toBeInTheDocument();
    expect(document.activeElement).toBe(document.getElementById("main"));
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
  });
});

describe("useSignOut", () => {
  it("clears the query cache and sync failures before leaving", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["notes"], [{ id: "x", body: "private text" }]);
    reportSyncFailure("note:x", { kind: "not-synced", message: "offline" });
    // Unsynced work on record: signing out asks first; here the user confirms.
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );
    const { result } = renderHook(() => ({ signOut: useSignOut(), failures: useSyncFailures() }), { wrapper });
    expect(result.current.failures).toHaveLength(1);
    await act(async () => {
      await result.current.signOut();
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(auth.signOut).toHaveBeenCalled();
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    expect(result.current.failures).toHaveLength(0);
  });

  it("stays signed in when the user declines to lose unsynced work", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["notes"], [{ id: "x", body: "private text" }]);
    reportSyncFailure("note:x", { kind: "not-synced", message: "offline" });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const signOutSpy = vi.fn(async () => {});
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <AuthContext.Provider value={{ ...auth, signOut: signOutSpy }}>{children}</AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );
    const { result } = renderHook(() => ({ signOut: useSignOut(), failures: useSyncFailures() }), { wrapper });
    await act(async () => {
      await result.current.signOut();
    });
    expect(signOutSpy).not.toHaveBeenCalled();
    expect(qc.getQueryData(["notes"])).toBeDefined();
    expect(result.current.failures).toHaveLength(1);
  });
});
