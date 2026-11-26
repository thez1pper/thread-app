import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reportSyncFailure, resetSyncState, useSyncFailures } from "../api/sync";
import { AuthContext, type AuthClient } from "../auth/AuthContext";
import { APP_TITLE, AppShell } from "./AppShell";
import { useSignOut } from "./useSignOut";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

afterEach(() => {
  resetSyncState();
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
});

describe("useSignOut", () => {
  it("clears the query cache and sync failures before leaving", async () => {
    const qc = new QueryClient();
    qc.setQueryData(["notes"], [{ id: "x", body: "private text" }]);
    reportSyncFailure("note:x", { kind: "not-synced", message: "offline" });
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
    expect(auth.signOut).toHaveBeenCalled();
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    expect(result.current.failures).toHaveLength(0);
  });
});
