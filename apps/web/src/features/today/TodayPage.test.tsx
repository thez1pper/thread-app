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

const block = {
  id: "b1",
  localDate: "2026-11-26",
  startMinute: 840,
  durationMin: 90,
  title: "Writing",
  taskId: null,
  habitId: "h-private",
  note: "coffee, laptop closed",
  status: "planned" as const,
  startedAt: null,
  completedAt: null,
  createdAt: "2026-11-26T08:00:00.000Z",
  updatedAt: "2026-11-26T08:00:00.000Z",
  task: null,
  habit: { id: "h-private", name: "Focus", kind: "quit" as const, masked: true },
};
const earlier = { ...block, id: "b0", startMinute: 480, durationMin: 30, title: "Review PRs", status: "done" as const, habitId: null, habit: null, note: null };
const overran = { ...block, id: "b2", startMinute: 600, durationMin: 30, title: "Inbox", status: "started" as const, habitId: null, habit: null, note: null };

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
  nextBlock: block,
  blocks: [earlier, overran, block],
  blocksLeft: 2,
  journalNoteId: null,
  dueTasks: [{ id: "t9", projectId: null, title: "Call the dentist", notes: null, status: "open", dueDate: "2026-11-24", sortOrder: 0, habitId: null, noteId: null, createdAt: "", updatedAt: "", completedAt: null, deletedAt: null }],
  reviewNudge: null,
  yesterdayUnlogged: [{ habitId: "h-private", name: "Focus" }],
  pausesEnding: [{ habitId: "h-private", name: "Focus", until: "2026-11-28" }],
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
  it("orders reset banner → agenda (main commitment, blocks in time order, anytime tasks) → habits → reminders → close, masking private habits", async () => {
    renderToday(base);
    const banner = await screen.findByTestId("active-reset");
    const main = screen.getByTestId("main-commitment");
    const slots = screen.getAllByTestId("agenda-block");
    const due = screen.getByTestId("due-tasks");
    const habitRow = screen.getByTestId("habit-row");
    const reminders = screen.getByTestId("reminders");
    const close = screen.getByTestId("day-close");
    const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(banner, main)).toBe(true);
    expect(follows(main, slots[0]!)).toBe(true);
    expect(follows(slots[1]!, due)).toBe(true);
    expect(follows(due, habitRow)).toBe(true);
    expect(follows(habitRow, reminders)).toBe(true);
    expect(follows(reminders, close)).toBe(true);

    expect(screen.getByText("3 blocks · 1 habit to check in · 1 due")).toBeInTheDocument();
    expect(banner).toHaveTextContent("Reset plan active · Focus");
    expect(main).toHaveTextContent("Chapter 3: finish the draft");
    // Chronological: the done 08:00 block first (struck through, no controls), then the 14:00 block marked next.
    expect(slots).toHaveLength(3);
    expect(slots[0]).toHaveTextContent("08:00 – 08:30");
    expect(slots[0]).toHaveTextContent("done");
    // Started at 10:00, over since 10:30, still waiting for done or skip – never closed by itself.
    expect(slots[1]).toHaveTextContent("Inbox");
    expect(slots[1]).toHaveTextContent("time is up");
    expect(slots[2]).toHaveTextContent("14:00 – 15:30");
    expect(slots[2]).toHaveTextContent("Focus");
    expect(slots[2]).toHaveTextContent("not checked in yet");
    expect(slots[2]).toHaveTextContent("next");
    expect(screen.getByText("now")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Start" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Done" })).toHaveLength(3); // main commitment + two open blocks
    expect(due).toHaveTextContent("Anytime today");
    expect(due).toHaveTextContent("Call the dentist");
    expect(due).toHaveTextContent("overdue · Nov 24");
    expect(screen.getByRole("button", { name: "Plan a block for: Call the dentist" })).toBeInTheDocument();

    // Compact habit row with the in-the-moment tools; the active session is picked up.
    expect(habitRow).toHaveTextContent("Focus");
    expect(screen.getByRole("button", { name: "Kept my rule" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset plan active – open it" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Urge already passed?" })).toBeInTheDocument();

    expect(reminders).toHaveTextContent("Yesterday: Focus has no check-in.");
    expect(reminders).toHaveTextContent("Pause for Focus ends Saturday.");
    expect(reminders).toHaveTextContent("No note for today yet.");
    expect(reminders).toHaveTextContent("never fill anything in");

    expect(close).toHaveTextContent("Focus – not checked in yet");
    expect(close).toHaveTextContent("Main commitment still open");
    expect(close).toHaveTextContent("2 blocks not finished");
    expect(close).toHaveTextContent("1 task due today or overdue");
    expect(close).toHaveTextContent("never counts as done");

    expect(document.body.textContent).not.toMatch(/porn/i);
    expect(document.body.textContent).not.toMatch(/missed/i);
    expect(screen.queryByText("Private")).not.toBeInTheDocument();
  });

  it("collapses done habits and shows the empty agenda when nothing is planned", async () => {
    const doneHabit = { ...privateHabit, id: "h-done", name: "Walk", kind: "build" as const, isPrivate: false, masked: false, displayLabel: null, current: { ...period, key: "day:done", state: "met" as const, progress: { kind: "build" as const, measure: "boolean" as const, unit: null, value: 1, minimum: 1, target: 1, skipped: false } } };
    renderToday({ ...base, items: [{ habit: doneHabit, entries: [] }], activeResets: [], mainCommitment: null, nextBlock: null, blocks: [], blocksLeft: 0, dueTasks: [], reviewNudge: { weekStart: "2026-11-16" }, yesterdayUnlogged: [], pausesEnding: [], journalNoteId: "n1" });
    expect(await screen.findByText("Nothing planned for today")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plan the day" })).toHaveAttribute("href", "/plan");
    expect(screen.getByText("Everything scheduled today has a check-in.", { selector: "[data-testid='habits-today'] p" })).toBeInTheDocument();
    const details = screen.getByText("Done today (1)").closest("details");
    expect(details).not.toHaveAttribute("open");
    expect(screen.getByRole("link", { name: "Review last week" })).toHaveAttribute("href", "/review?week=2026-11-16");
    expect(screen.queryByTestId("due-tasks")).not.toBeInTheDocument();
    expect(screen.queryByTestId("active-reset")).not.toBeInTheDocument();
    expect(screen.getByText("0 blocks · 0 habits to check in")).toBeInTheDocument();
  });

  it("shows a glance at tomorrow from the evening on", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("/api/plan/week")
          ? { from: "2026-11-23", to: "2026-11-29", today: "2026-11-26", days: [{ date: "2026-11-27", blocks: { planned: 2, done: 0, skipped: 0 }, main: { title: "Send the draft", completed: false }, due: 1 }] }
          : url.includes("/api/today")
            ? { ...base, nowMinute: 20 * 60 }
            : { habits: [privateHabit] };
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <AuthContext.Provider value={auth}>
            <TodayPage />
          </AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    const tomorrow = await screen.findByTestId("tomorrow");
    expect(tomorrow).toHaveTextContent("2 blocks · main commitment: Send the draft · 1 task due");
    expect(screen.getByRole("link", { name: "Plan tomorrow" })).toHaveAttribute("href", "/plan?date=2026-11-27");
  });

  it("reminds about a backup once the workspace is old enough and this device never exported", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("/api/today") ? { ...base, reviewNudge: null, yesterdayUnlogged: [], pausesEnding: [] } : { habits: [{ ...privateHabit, createdAt: "2026-01-01T10:00:00.000Z" }] };
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <AuthContext.Provider value={auth}>
            <TodayPage />
          </AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/No backup from this device in a while/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Your data" })).toHaveAttribute("href", "/settings");
  });

  it("shows the welcome card when the account has no habits at all", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("/api/today") ? { ...base, items: [], activeResets: [], mainCommitment: null, nextBlock: null, blocks: [], blocksLeft: 0, dueTasks: [], yesterdayUnlogged: [], pausesEnding: [] } : { habits: [] };
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <AuthContext.Provider value={auth}>
            <TodayPage />
          </AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByTestId("welcome")).toHaveTextContent("How Thread works");
  });
});
