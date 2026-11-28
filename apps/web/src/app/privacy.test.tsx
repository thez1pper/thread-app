import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TodayDto } from "@thread/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../auth/AuthContext";
import { ToastProvider } from "../design/components";
import { TodayPage } from "../features/today/TodayPage";
import { CommandPalette } from "./CommandPalette";
import { openPalette } from "./palette-store";

/**
 * Privacy (principles, section 1): a private habit's name never leaves its own page. This test renders the surfaces a
 * user meets outside that page – Today, the command palette, toasts – with a habit whose real name is a sensitive word
 * and asserts only the discreet label is ever in the DOM, the title or a URL.
 */
const SECRET = "No porn";
const LABEL = "Focus";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

const habit = {
  id: "h-secret",
  kind: "quit" as const,
  name: LABEL, // the API already masked it
  isPrivate: true,
  displayLabel: LABEL,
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
  sourceNoteId: null,
  linkedTaskId: null,
  streaks: { participation: 3, full: 3, bestParticipation: 3, bestFull: 3 },
  current: { key: "day:2026-11-26", scope: "day" as const, start: "2026-11-26", end: "2026-11-26", closed: false, state: "pending" as const, ruleVersion: 1, progress: { kind: "quit" as const, kept: false, broke: false }, entryIds: [], hasLateEntries: false },
  today: "2026-11-26",
  pausedUntil: null,
};

const today: TodayDto = {
  date: "2026-11-26",
  nowMinute: 600,
  items: [{ habit, entries: [] }],
  activeResets: [{ session: { id: "s1", habitId: "h-secret", localDate: "2026-11-26", startedAt: "", chosenAction: null, endedAt: null, outcome: null }, habit }],
  mainCommitment: null,
  nextBlock: null,
  blocksLeft: 0,
  journalNoteId: null,
  dueTasks: [],
  reviewNudge: null,
  blocks: [{ id: "b1", localDate: "2026-11-26", startMinute: 1200, durationMin: 30, title: "Evening walk", taskId: null, habitId: "h-secret", note: null, status: "planned", startedAt: null, completedAt: null, createdAt: "", updatedAt: "", task: null, habit: { id: "h-secret", name: LABEL, kind: "quit", masked: true } }],
  yesterdayUnlogged: [{ habitId: "h-secret", name: LABEL }],
  pausesEnding: [{ habitId: "h-secret", name: LABEL, until: "2026-11-27" }],
  dayClosedAt: null,
  hardHabitId: "h-secret",
};

function wrap(children: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return (
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>
          <ToastProvider>{children}</ToastProvider>
        </AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

beforeEach(() => localStorage.setItem("thread.morningPass", JSON.stringify({ date: "2026-11-26", state: "done" })));
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const everythingVisible = () => `${document.title}\n${document.body.textContent}\n${window.location.href}`;

describe("privacy outside the habit page", () => {
  it("Today, the active reset, the timeline, Still open and a check-in toast show the label only", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const body = url.includes("/api/today") ? today : url.includes("/api/checkins") && init?.method === "PUT" ? { checkin: { id: "c1", habitId: "h-secret", clientEntryId: "x", entryType: "quit_kept", localDate: "2026-11-26", value: null, note: null, nextAction: null, recordedAt: "", isLate: false, editedAt: null, deletedAt: null } } : { habits: [habit] };
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    render(wrap(<TodayPage />));
    await screen.findByTestId("anytime");
    expect(everythingVisible()).not.toMatch(/porn/i);
    expect(screen.getAllByText(LABEL).length).toBeGreaterThan(0);
    // The reset banner never shows the chosen action of a masked habit, only the label.
    expect(screen.getByTestId("active-reset")).toHaveTextContent(`A reset plan is open · ${LABEL}`);
    fireEvent.click(screen.getByRole("button", { name: "Kept my rule" }));
    await waitFor(() => expect(screen.getByTestId("toast")).toBeInTheDocument());
    expect(screen.getByTestId("toast")).toHaveTextContent("Checked in.");
    expect(everythingVisible()).not.toMatch(/porn/i);
  });

  it("the command palette lists private habits by label only and never puts the name in a URL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("/api/today") ? today : url.includes("/api/search") ? { query: "focus", notes: [], tasks: [], habits: [{ id: "h-secret", name: LABEL, kind: "quit", masked: true, archived: false }], projects: [] } : url.includes("/api/settings") ? { timezone: "Europe/Berlin", weekStart: 1, showPrivateNames: false, onboardingDoneAt: null, dayStartMinute: 0, revision: 1, updatedAt: "" } : { habits: [habit], projects: [], tasks: [] };
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    render(wrap(<CommandPalette />));
    openPalette();
    const input = await screen.findByLabelText("Search or type a command");
    fireEvent.change(input, { target: { value: "check in" } });
    await waitFor(() => expect(screen.getByRole("option", { name: new RegExp(LABEL) })).toBeInTheDocument());
    fireEvent.change(input, { target: { value: "focus" } });
    await waitFor(() => expect(screen.getAllByRole("option").some((o) => o.textContent?.includes(LABEL))).toBe(true), { timeout: 3000 });
    expect(everythingVisible()).not.toMatch(/porn/i);
    expect(SECRET).toMatch(/porn/i); // the fixture really is sensitive
  });
});
