import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { Backfill } from "./Backfill";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

function renderBackfill() {
  const calls: Array<{ url: string; body: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(JSON.stringify({ checkin: { id: "c1" }, created: true, habit: {} }), { status: 201, headers: { "content-type": "application/json" } });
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
  render(<Backfill habit={{ id: "h1", kind: "quit", rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it" }, today: "2026-11-26", entries: [] }} />, { wrapper });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("Backfill", () => {
  it("logs a check-in for the chosen past day (default yesterday) and says it is a late entry", async () => {
    const calls = renderBackfill();
    fireEvent.click(screen.getByRole("button", { name: "Log a past day" }));
    const day = screen.getByLabelText("Past day");
    expect(day).toHaveValue("2026-11-25");
    expect(day).toHaveAttribute("max", "2026-11-25");
    fireEvent.change(day, { target: { value: "2026-11-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Kept my rule" }));
    await waitFor(() => expect(calls.length).toBe(1));
    expect(calls[0]!.url).toMatch(/\/api\/checkins\/[0-9a-f-]{36}$/);
    expect(calls[0]!.body).toMatchObject({ habitId: "h1", entryType: "quit_kept", localDate: "2026-11-20", value: null });
    expect(await screen.findByText(/Saved as a late entry/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/shame|clean|purity/i);
  });
});
