import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TodayDto } from "@thread/core";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { TodayPage } from "./TodayPage";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

const period = {
  key: "day:2026-11-26",
  scope: "day" as const,
  start: "2026-11-26",
  end: "2026-11-26",
  closed: false,
  state: "pending" as const,
  ruleVersion: 1,
  progress: { kind: "quit" as const, kept: false, broke: false },
  entryIds: [],
  hasLateEntries: false,
};

const privateHabit = {
  id: "h-private",
  kind: "quit" as const,
  name: "Focus",
  isPrivate: true,
  displayLabel: "Focus",
  masked: true,
  sortOrder: 0,
  createdAt: "2026-11-20T10:00:00.000Z",
  archivedAt: null,
  rule: null,
  ruleVersion: 1,
  ruleEffectiveFrom: "2026-11-20",
  sentence: null,
  reason: null,
  alternatives: [],
  streaks: { participation: 6, full: 6, bestParticipation: 6, bestFull: 6 },
  current: period,
  today: "2026-11-26",
};

const today: TodayDto = {
  date: "2026-11-26",
  items: [{ habit: privateHabit, entries: [] }],
  activeResets: [
    {
      session: { id: "s1", habitId: "h-private", localDate: "2026-11-26", startedAt: "2026-11-26T12:00:00.000Z", chosenAction: null, endedAt: null, outcome: null },
      habit: privateHabit,
    },
  ],
};

function renderToday(payload: TodayDto) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } })),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  return render(<TodayPage />, { wrapper });
}

afterEach(() => vi.unstubAllGlobals());

describe("TodayPage", () => {
  it("shows an active reset plan above the check-ins and only the discreet label for a private habit", async () => {
    renderToday(today);
    const banner = await screen.findByTestId("active-reset");
    const card = await screen.findByTestId("checkin-card");
    expect(banner.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(banner).toHaveTextContent("Reset plan active · Focus");
    expect(banner).toHaveTextContent("Your chosen action is on the habit page.");
    expect(screen.getByRole("button", { name: "Urge passed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kept my rule" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Broke my rule" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/porn/i);
    expect(document.body.textContent).not.toMatch(/missed/i);
  });

  it("renders the empty state without any reset banner when nothing is scheduled", async () => {
    renderToday({ date: "2026-11-26", items: [], activeResets: [] });
    expect(await screen.findByText("Nothing scheduled today")).toBeInTheDocument();
    expect(screen.queryByTestId("active-reset")).not.toBeInTheDocument();
  });
});
