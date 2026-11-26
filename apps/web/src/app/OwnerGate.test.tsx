import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../auth/AuthContext";
import { OwnerGate } from "./OwnerGate";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderGate(fetchImpl: typeof fetch, signOut = vi.fn(async () => {})) {
  vi.stubGlobal("fetch", fetchImpl);
  // useMe() retries transport errors on purpose; make those retries instant in tests.
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "token", signOut };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  return { ...render(<OwnerGate>workspace content</OwnerGate>, { wrapper }), qc, signOut };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OwnerGate", () => {
  it("blocks a valid identity that is not the owner and offers sign-out", async () => {
    const { signOut } = renderGate(vi.fn(async () => jsonResponse(403, { error: "not_an_owner" })));
    expect(await screen.findByText(/isn't the owner of this workspace/i)).toBeInTheDocument();
    expect(screen.queryByText("workspace content")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it("explains a rejected session with the server's reason", async () => {
    renderGate(vi.fn(async () => jsonResponse(401, { error: "unauthorized", message: "Invalid or expired token" })));
    expect(await screen.findByText(/not signed in/i)).toBeInTheDocument();
    expect(screen.getByText(/invalid or expired token/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sign in again/i })).toBeInTheDocument();
  });

  it("offers retry when the server is unreachable", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    renderGate(fetchMock as unknown as typeof fetch);
    expect(await screen.findByText(/can't reach the server/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("renders the workspace for the owner", async () => {
    renderGate(
      vi.fn(async () =>
        jsonResponse(200, {
          ownerId: "11111111-1111-4111-8111-111111111111",
          settings: { timezone: "Europe/Berlin", weekStart: 1, revision: 1, updatedAt: new Date().toISOString() },
        }),
      ),
    );
    expect(await screen.findByText("workspace content")).toBeInTheDocument();
  });
});
