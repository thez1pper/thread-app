import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReviewDto } from "@thread/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { ReviewPage } from "./ReviewPage";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

const period = (start: string, state: "met" | "met_full" | "missed" | "not_logged" | "pending") => ({
  key: `day:${start}`,
  scope: "day" as const,
  start,
  end: start,
  closed: true,
  state,
  ruleVersion: 1,
  progress: { kind: "build" as const, measure: "duration" as const, unit: "min", value: 0, minimum: 5, target: 20, skipped: false },
  entryIds: [],
  hasLateEntries: false,
});

const review: ReviewDto = {
  weekStart: "2026-11-16",
  weekEnd: "2026-11-22",
  today: "2026-11-26",
  closed: true,
  totals: { scheduled: 10, met: 6, metFull: 1, missed: 2, notLogged: 2, pending: 0 },
  totalsSentence: "6 of 10 scheduled periods met · 1 at full target · 2 missed · 2 not logged",
  habits: [
    {
      habit: {
        id: "w",
        kind: "build",
        name: "Writing",
        isPrivate: false,
        displayLabel: null,
        masked: false,
        sortOrder: 0,
        createdAt: "",
        archivedAt: null,
        rule: null,
        ruleVersion: 1,
        ruleEffectiveFrom: "2026-11-16",
        sentence: null,
        reason: null,
        alternatives: [],
        sourceNoteId: null,
        linkedTaskId: null,
        streaks: { participation: 0, full: 0, bestParticipation: 0, bestFull: 0 },
        current: null,
        today: "2026-11-26",
        pausedUntil: null,
      },
      counts: { scheduled: 3, met: 2, metFull: 1, missed: 0, notLogged: 1, pending: 0 },
      sentence: "2 of 3 scheduled days met · 1 at full target · 1 not logged",
      periods: [period("2026-11-16", "met_full"), period("2026-11-18", "met"), period("2026-11-20", "not_logged")],
      unit: "day",
      pausedDays: 2,
    },
  ],
  privateHidden: 1,
  tasks: { done: 1, dropped: 0, createdOpen: 2 },
  blocks: { planned: 2, done: 1, skipped: 0 },
  mainCommitments: { set: 2, completed: 1 },
  urges: 0,
  review: null,
  previous: { weekStart: "2026-11-09", obstacle: null, change: "Phone charges in the kitchen", changeKind: "none", changeRefId: null, completedAt: "2026-11-15T20:00:00.000Z", updatedAt: "" },
  previousTotals: { scheduled: 3, met: 1, metFull: 0, missed: 1, notLogged: 1, pending: 0 },
  patterns: [],
};

const week = { from: "2026-11-23", to: "2026-11-29", today: "2026-11-26", days: [23, 24, 25, 26, 27, 28, 29].map((d) => ({ date: `2026-11-${d}`, blocks: { planned: d === 24 ? 1 : 0, done: 0, skipped: 0 }, main: null, due: 0 })) };

function renderReview(payload: ReviewDto) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
      const body = url.includes("/api/review") && (init?.method ?? "GET") === "GET" ? payload : url.includes("/api/plan/week") ? week : url.includes("/api/review") ? { weekStart: payload.weekStart, completedAt: null } : { habits: [] };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={["/review?week=2026-11-18"]}>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  render(<ReviewPage />, { wrapper });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("ReviewPage", () => {
  it("walks the session in order: numbers with denominators → last week's change → one obstacle → one change → next week → week closed", async () => {
    const calls = renderReview(review);
    // Step 1: numbers, private habits hidden by default, plan vs. reality.
    expect(await screen.findByTestId("totals")).toHaveTextContent("6");
    expect(screen.getByText(/of 10 closed scheduled periods/)).toBeInTheDocument();
    expect(screen.getByText(/excluding 1 private habit/)).toBeInTheDocument();
    expect(screen.getByText(/60% of 10 closed periods \(not logged counts as not met\)/)).toBeInTheDocument();
    expect(screen.getByTestId("habit-sentence")).toHaveTextContent("2 of 3 scheduled days met · 1 at full target · 1 not logged");
    expect(screen.getByRole("button", { name: "Show 1 private (masked)" })).toBeInTheDocument();
    expect(screen.getByTestId("previous-totals")).toHaveTextContent("Last week: 1 met · 1 missed · 1 not logged – of 3 closed scheduled periods");
    expect(screen.getByText("Blocks planned 2, kept 1, skipped 0.")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 completed")).toBeInTheDocument();
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByRole("button", { name: "Copy summary as text" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(text).toContain("of 10 closed scheduled periods");
    expect(text).toContain("excluding 1 private habit");
    expect(text).toContain("blocks planned 2, kept 1, skipped 0");
    expect(text).not.toMatch(/porn/i);
    expect(document.querySelectorAll(".btn-primary")).toHaveLength(1);

    // Step 2: last week's change, without a verdict.
    fireEvent.click(screen.getByRole("button", { name: "Next: last week's change" }));
    expect(screen.getByTestId("previous-change")).toHaveTextContent("Phone charges in the kitchen");

    // Step 3: one obstacle.
    fireEvent.click(screen.getByRole("button", { name: "Next: the obstacle" }));
    fireEvent.change(screen.getByLabelText("Recurring obstacle"), { target: { value: "Evenings are gone." } });
    fireEvent.click(screen.getByRole("button", { name: "Next: one change" }));

    // Step 4: one change – the primary explains why it waits.
    expect(screen.getByLabelText("One change for next week")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Block next week" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save as a task" })).toBeDisabled();
    expect(screen.getByText("Write the change in one line – or choose “Just note it” and leave it empty.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("One change for next week"), { target: { value: "Write at 7:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Save as a task" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/api/tasks") && c.method === "POST")).toBe(true));
    await waitFor(() => expect(calls.some((c) => c.url.includes("/api/review/2026-11-16") && c.method === "PUT")).toBe(true));
    const firstSave = calls.find((c) => c.url.includes("/api/review/2026-11-16") && c.method === "PUT")!;
    expect(firstSave.body).toMatchObject({ obstacle: "Evenings are gone.", change: "Write at 7:30", changeKind: "task", completed: false });

    // Step 5: next week at a glance, then the week closes.
    expect(await screen.findByText("Next week at a glance")).toBeInTheDocument();
    expect(await screen.findByText("Tuesday")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close the week" }));
    await waitFor(() => expect(calls.filter((c) => c.url.includes("/api/review/2026-11-16") && c.method === "PUT")).toHaveLength(2));
    const closeSave = calls.filter((c) => c.url.includes("/api/review/2026-11-16") && c.method === "PUT")[1]!;
    expect(closeSave.body).toMatchObject({ completed: true });
  });

  it("opens a reviewed week on its summary and offers to edit", async () => {
    renderReview({ ...review, review: { weekStart: "2026-11-16", obstacle: "Late nights", change: "Lights out at 23:00", changeKind: "none", changeRefId: null, completedAt: "2026-11-23T19:00:00.000Z", updatedAt: "" } });
    expect(await screen.findByText(/Week closed\./)).toBeInTheDocument();
    expect(screen.getByTestId("review-summary")).toHaveTextContent("One change: Lights out at 23:00");
    fireEvent.click(screen.getByRole("button", { name: "Edit this review" }));
    expect(await screen.findByRole("button", { name: "Next: last week's change" })).toBeInTheDocument();
  });
});
