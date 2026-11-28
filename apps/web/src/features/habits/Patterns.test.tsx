import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { HabitPatternDto } from "@thread/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { ToastProvider } from "../../design/components";
import { Patterns } from "./Patterns";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

const patterns: HabitPatternDto[] = [
  {
    habitId: "h1",
    habitName: "Focus",
    pattern: { id: "missed-weekday", sentence: "Missed 4 of 7 Fridays.", numerator: 4, denominator: 7, suggestion: { kind: "block", weekday: 5, startMinute: 450, label: "Block Fridays 07:30" } },
  },
  {
    habitId: "h1",
    habitName: "Focus",
    pattern: { id: "urge-window", sentence: "Most urges between 21:00 and 23:00 (12 of 12).", numerator: 12, denominator: 12, suggestion: { kind: "reminder", minute: 1230, label: "Daily reminder at 20:30, before the window" } },
  },
];

function setup(compact = false) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
      const body = url.endsWith("/api/plan/blocks") ? { id: "b1", localDate: "2026-11-27", startMinute: 450, durationMin: 30, status: "planned" } : { reminder: null };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>
          <ToastProvider>{children}</ToastProvider>
        </AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  render(<Patterns patterns={patterns} today="2026-11-26" compact={compact} />, { wrapper });
  return { calls };
}

afterEach(() => vi.unstubAllGlobals());

describe("Patterns", () => {
  it("shows each sentence with its denominator and exactly one suggestion button", () => {
    setup();
    expect(screen.getByText("Missed 4 of 7 Fridays.")).toBeInTheDocument();
    expect(screen.getByText("Most urges between 21:00 and 23:00 (12 of 12).")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getByText("4 of 7 · one suggestion, undo from the toast")).toBeInTheDocument();
  });

  it("the block suggestion creates one block on the next such weekday and can be undone from the toast", async () => {
    const { calls } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Block Fridays 07:30" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/api/plan/blocks") && c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")!.body).toMatchObject({ localDate: "2026-11-27", startMinute: 450, durationMin: 30, habitId: "h1", title: "Focus" });
    expect(await screen.findByText("Block added for Friday.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/api/plan/blocks/b1") && c.method === "DELETE")).toBe(true));
  });

  it("the reminder suggestion sets the daily reminder; undo switches it off again", async () => {
    const { calls } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Daily reminder at 20:30, before the window" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/api/push/reminder") && c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.url.endsWith("/api/push/reminder"))!.body).toEqual({ minute: 1230 });
    expect(await screen.findByText("Daily reminder set.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.filter((c) => c.url.endsWith("/api/push/reminder")).at(-1)!.body).toEqual({ minute: null }));
  });

  it("in the review it prefixes the name it was given – the label, never anything else", () => {
    setup(true);
    expect(screen.getByText(/Focus: Missed 4 of 7 Fridays\./)).toBeInTheDocument();
    expect(screen.queryByText("Patterns")).not.toBeInTheDocument();
  });
});
