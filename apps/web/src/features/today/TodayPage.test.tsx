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
  sourceNoteId: null,
  linkedTaskId: null,
  streaks: { participation: 6, full: 6, bestParticipation: 6, bestFull: 6 },
  current: period,
  today: "2026-11-26",
  pausedUntil: null,
};

const base: TodayDto = {
  date: "2026-11-26",
  nowMinute: 780,
  items: [{ habit: privateHabit, entries: [] }],
  activeResets: [
    {
      session: { id: "s1", habitId: "h-private", localDate: "2026-11-26", startedAt: "2026-11-26T12:00:00.000Z", chosenAction: null, endedAt: null, outcome: null },
      habit: privateHabit,
    },
  ],
  mainCommitment: {
    localDate: "2026-11-26",
    mainTaskId: null,
    mainText: "Chapter 3: finish the draft",
    completedAt: null,
    updatedAt: "2026-11-26T08:00:00.000Z",
    mainTask: null,
    title: "Chapter 3: finish the draft",
  },
  nextBlock: {
    id: "b1",
    localDate: "2026-11-26",
    startMinute: 840,
    durationMin: 90,
    title: "Writing",
    taskId: null,
    habitId: "h-private",
    note: "coffee, laptop closed",
    status: "planned",
    startedAt: null,
    completedAt: null,
    createdAt: "2026-11-26T08:00:00.000Z",
    updatedAt: "2026-11-26T08:00:00.000Z",
    task: null,
    habit: { id: "h-private", name: "Focus", kind: "quit", masked: true },
  },
  blocksLeft: 2,
  journalNoteId: null,
  dueTasks: [{ id: "t9", projectId: null, title: "Call the dentist", notes: null, status: "open", dueDate: "2026-11-24", sortOrder: 0, habitId: null, noteId: null, createdAt: "", updatedAt: "", completedAt: null, deletedAt: null }],
  reviewNudge: null,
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
  it("orders reset banner → check-ins → main commitment → next block, masking private habits", async () => {
    renderToday(base);
    const banner = await screen.findByTestId("active-reset");
    const card = await screen.findByTestId("checkin-card");
    const main = await screen.findByTestId("main-commitment");
    const block = await screen.findByTestId("next-block");
    const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(banner, card)).toBe(true);
    expect(follows(card, main)).toBe(true);
    expect(follows(main, block)).toBe(true);
    expect(banner).toHaveTextContent("Reset plan active · Focus");
    expect(main).toHaveTextContent("Chapter 3: finish the draft");
    expect(block).toHaveTextContent("14:00 – 15:30");
    expect(block).toHaveTextContent("Focus");
    expect(screen.getByRole("button", { name: "Start block" })).toBeInTheDocument();
    expect(screen.getByTestId("day-close")).toHaveTextContent("Focus – not checked in yet");
    expect(screen.getByTestId("day-close")).toHaveTextContent("Main commitment still open");
    expect(screen.getByTestId("day-close")).toHaveTextContent("never counts as done");
    expect(screen.getByTestId("day-close")).toHaveTextContent("No note for today yet");
    // In-the-moment tools sit on the card itself; the active session is picked up.
    expect(screen.getByRole("button", { name: "Reset plan active – open it" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Urge passed – log it" })).toBeInTheDocument();
    expect(screen.getByTestId("due-tasks")).toHaveTextContent("Call the dentist");
    expect(screen.getByTestId("due-tasks")).toHaveTextContent("overdue · Nov 24");
    expect(screen.getByTestId("day-close")).toHaveTextContent("1 task due today or overdue");
    expect(document.body.textContent).not.toMatch(/porn/i);
    expect(document.body.textContent).not.toMatch(/missed/i);
  });

  it("renders empty states without banners when nothing is planned", async () => {
    renderToday({ ...base, items: [], activeResets: [], mainCommitment: null, nextBlock: null, blocksLeft: 0, dueTasks: [], reviewNudge: { weekStart: "2026-11-16" } });
    expect(await screen.findByText("Nothing scheduled today")).toBeInTheDocument();
    expect(screen.getByText("Nothing committed")).toBeInTheDocument();
    expect(screen.getByText("No block planned")).toBeInTheDocument();
    expect(screen.queryByTestId("active-reset")).not.toBeInTheDocument();
    expect(screen.queryByTestId("due-tasks")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review last week" })).toHaveAttribute("href", "/review?week=2026-11-16");
  });
});
