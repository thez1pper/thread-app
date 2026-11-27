import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { RemindersCard } from "./RemindersCard";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

function renderCard(status: unknown) {
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null });
      const body = method === "PUT" ? { reminder: { minute: 1230 } } : status;
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  render(<RemindersCard />, { wrapper });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("RemindersCard", () => {
  it("says plainly when the server has no push keys", async () => {
    renderCard({ configured: false, publicKey: null, reminder: null, subscriptions: [] });
    expect(await screen.findByText(/Reminders are not set up on this server/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Turn on" })).not.toBeInTheDocument();
  });

  it("turns the reminder on at the chosen time and lists devices with host and label only", async () => {
    const calls = renderCard({
      configured: true,
      publicKey: "k",
      reminder: null,
      subscriptions: [{ id: "s1", label: "Android · Chrome", endpointHost: "fcm.googleapis.com", createdAt: "2026-11-27T08:00:00.000Z", lastSentAt: null, failures: 0 }],
    });
    expect(await screen.findByText(/No habit names, no notes, no task titles/)).toBeInTheDocument();
    expect(screen.getByText(/Android · Chrome/)).toBeInTheDocument();
    expect(screen.getByText(/fcm.googleapis.com/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Time (planning time zone)"), { target: { value: "20:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ minute: 1230 }));
  });
});
