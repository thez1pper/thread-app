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
};

afterEach(() => vi.unstubAllGlobals());

describe("ReviewPage", () => {
  it("shows counts with named denominators, hides private habits by default, and offers one change", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("/api/review") ? review : { habits: [] };
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={["/review?week=2026-11-18"]}>
        <QueryClientProvider client={qc}>
          <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );
    render(<ReviewPage />, { wrapper });
    expect(await screen.findByTestId("totals")).toHaveTextContent("6");
    expect(screen.getByText(/of 10 closed scheduled periods/)).toBeInTheDocument();
    expect(screen.getByText(/excluding 1 private habit/)).toBeInTheDocument();
    expect(screen.getByText(/60% of 10 closed periods \(not logged counts as not met\)/)).toBeInTheDocument();
    expect(screen.getByTestId("habit-sentence")).toHaveTextContent("2 of 3 scheduled days met · 1 at full target · 1 not logged");
    expect(screen.getByRole("button", { name: "Show 1 private (masked)" })).toBeInTheDocument();
    expect(screen.getByTestId("previous-change")).toHaveTextContent("Phone charges in the kitchen");
    expect(screen.getByTestId("previous-totals")).toHaveTextContent("Last week: 1 met · 1 missed · 1 not logged – of 3 closed scheduled periods");
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    fireEvent.click(screen.getByRole("button", { name: "Copy summary as text" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const text = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(text).toContain("of 10 closed scheduled periods");
    expect(text).toContain("excluding 1 private habit");
    expect(text).toContain("2 of 3 scheduled days met · 1 at full target · 1 not logged");
    expect(text).toContain("Last week: 1 met · 1 missed · 1 not logged");
    expect(text).not.toMatch(/porn/i);
    expect(await screen.findByText(/Copied – private habits are included only if shown above/)).toBeInTheDocument();
    expect(screen.getByLabelText("One change for next week")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Block next week" })).toBeInTheDocument();
    expect(screen.getByText("1 of 2 completed")).toBeInTheDocument();
  });
});
