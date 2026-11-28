import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TodayDto } from "@thread/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
    closedAt: null,
    hardHabitId: null,
    updatedAt: "2026-11-26T08:00:00.000Z",
    mainTask: null,
    title: "Chapter 3: finish the draft",
  },
  dayClosedAt: null,
  hardHabitId: null,
  nextBlock: block,
  blocks: [earlier, overran, block],
  blocksLeft: 2,
  journalNoteId: null,
  dueTasks: [{ id: "t9", projectId: null, title: "Call the dentist", notes: null, status: "open", dueDate: "2026-11-24", sortOrder: 0, habitId: null, noteId: "n-src", createdAt: "", updatedAt: "", completedAt: null, deletedAt: null }],
  reviewNudge: null,
  yesterdayUnlogged: [{ habitId: "h-private", name: "Focus" }],
  pausesEnding: [{ habitId: "h-private", name: "Focus", until: "2026-11-28" }],
};

const quiet: TodayDto = { ...base, items: [], activeResets: [], mainCommitment: null, nextBlock: null, blocks: [], blocksLeft: 0, dueTasks: [], reviewNudge: null, yesterdayUnlogged: [], pausesEnding: [], journalNoteId: null };

function renderToday(payload: TodayDto, extra?: (url: string) => unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes("/api/today") ? payload : (extra?.(url) ?? { habits: [privateHabit] });
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }),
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

const primaries = () => Array.from(document.querySelectorAll(".btn-primary")).map((el) => el.textContent?.trim());

// The morning pass is device-local; the fixture day counts as already passed unless a test says otherwise.
beforeEach(() => localStorage.setItem("thread.morningPass", JSON.stringify({ date: "2026-11-26", state: "done" })));
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("TodayPage", () => {
  it("orders reset banner → your day (main commitment, earlier today, open blocks, anytime: tasks then habits) → still open, masking private habits", async () => {
    renderToday(base);
    const banner = await screen.findByTestId("active-reset");
    const main = screen.getByTestId("main-commitment");
    const earlierToday = screen.getByTestId("earlier-today");
    const slots = screen.getAllByTestId("agenda-block");
    const anytime = screen.getByTestId("anytime");
    const habitRow = screen.getByTestId("habit-row");
    const open = screen.getByTestId("still-open");
    const follows = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(banner, main)).toBe(true);
    expect(follows(main, earlierToday)).toBe(true);
    expect(follows(earlierToday, slots[0]!)).toBe(true);
    expect(follows(slots[1]!, anytime)).toBe(true);
    expect(anytime).toContainElement(habitRow);
    expect(follows(screen.getByLabelText("Done: Call the dentist"), habitRow)).toBe(true); // tasks come before the habit rows (D82)
    expect(follows(anytime, open)).toBe(true);
    // The old separate sections are gone: one timeline, then Still open.
    expect(screen.queryByTestId("habits-today")).not.toBeInTheDocument();
    expect(screen.queryByTestId("reminders")).not.toBeInTheDocument();

    expect(screen.getByText("3 blocks · 1 habit to check in · 1 due")).toBeInTheDocument();
    expect(banner).toHaveTextContent("A reset plan is open · Focus");
    expect(main).toHaveTextContent("Chapter 3: finish the draft");
    // Done and skipped blocks are folded away, closed by default.
    expect(earlierToday).toHaveTextContent("Earlier today (1)");
    expect(earlierToday).toHaveTextContent("Review PRs");
    expect(earlierToday).not.toHaveAttribute("open");
    // Open blocks in time order: the overran one asks once, the next one carries its origin and relation line.
    expect(slots).toHaveLength(2);
    expect(slots[0]).toHaveTextContent("Inbox");
    expect(slots[0]).toHaveTextContent("time is up");
    expect(slots[0]).toHaveTextContent("Done? Only your tap records it");
    expect(slots[1]).toHaveTextContent("14:00 – 15:30");
    expect(slots[1]).toHaveTextContent("from Plan");
    expect(slots[1]).toHaveTextContent("rule: Focus");
    expect(slots[1]).toHaveTextContent("check in separately");
    expect(slots[1]).toHaveTextContent("next");
    expect(screen.getByText("now")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Start" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Done" })).toHaveLength(3); // main commitment + two open blocks
    // Anytime: the habit row names its origin and window; the task row names its origin and amber overdue badge.
    expect(habitRow).toHaveTextContent("Focus");
    expect(habitRow).toHaveTextContent("rule");
    expect(habitRow).toHaveTextContent("window 14:00–15:30");
    expect(anytime).toHaveTextContent("Call the dentist");
    expect(anytime).toHaveTextContent("from Plan · from note");
    expect(anytime).toHaveTextContent("overdue · Nov 24");
    expect(anytime.querySelector(".badge-warn")).not.toBeNull();
    expect(anytime.querySelector(".badge-danger")).toBeNull();
    expect(screen.getByRole("button", { name: "Plan a block for: Call the dentist" })).toBeInTheDocument();

    // One primary control on the page (D60): no block is running at 13:00, so it is the first open check-in.
    expect(primaries()).toEqual(["Kept my rule"]);
    // The teal edge (D68/D71) marks the same surface as the primary action – one on the page.
    expect(document.querySelectorAll(".row-item.primary")).toHaveLength(1);
    expect(document.querySelectorAll(".slot.now")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Continue the reset plan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Urge already passed?" })).toBeInTheDocument();

    expect(open).toHaveTextContent("Focus – not checked in yet");
    expect(open).toHaveTextContent("Main commitment still open");
    expect(open).toHaveTextContent("2 blocks not finished");
    expect(open).toHaveTextContent("1 task due today or overdue");
    expect(open).toHaveTextContent("Yesterday: Focus has no check-in.");
    expect(screen.getByRole("link", { name: "Log a past day" })).toHaveAttribute("href", "/habits/h-private");
    expect(open).toHaveTextContent("Pause for Focus ends Saturday.");
    expect(open).toHaveTextContent("No note for today yet.");
    expect(open).toHaveTextContent("Nothing is recorded until you check in.");
    expect(screen.queryByTestId("tomorrow")).not.toBeInTheDocument();

    expect(document.body.textContent).not.toMatch(/porn/i);
    expect(document.body.textContent).not.toMatch(/missed/i);
    expect(screen.queryByText("Private")).not.toBeInTheDocument();
  });

  it("makes the running block the primary action and leaves the check-in secondary", async () => {
    renderToday({ ...base, nowMinute: 850 });
    const slots = await screen.findAllByTestId("agenda-block");
    expect(slots[1]).toHaveTextContent("now");
    expect(primaries()).toEqual(["Start"]);
    expect(screen.getByRole("button", { name: "Kept my rule" })).not.toHaveClass("btn-primary");
    expect(document.querySelectorAll(".slot.now")).toHaveLength(1);
    expect(document.querySelectorAll(".row-item.primary")).toHaveLength(0);
  });

  it("shows the quiet commitment link, the empty agenda and collapsed done habits", async () => {
    const doneHabit = { ...privateHabit, id: "h-done", name: "Walk", kind: "build" as const, isPrivate: false, masked: false, displayLabel: null, current: { ...period, key: "day:done", state: "met" as const, progress: { kind: "build" as const, measure: "boolean" as const, unit: null, value: 1, minimum: 1, target: 1, skipped: false } } };
    renderToday({ ...quiet, items: [{ habit: doneHabit, entries: [] }], reviewNudge: { weekStart: "2026-11-16" }, journalNoteId: "n1" });
    expect(await screen.findByText("No blocks planned yet")).toBeInTheDocument();
    expect(screen.getByText("Choose one thing to focus on, then add time if it helps.", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Plan a block" })).toHaveAttribute("href", "/plan?open=1");
    const main = screen.getByTestId("main-commitment");
    expect(main).toHaveTextContent("No main commitment yet.");
    expect(screen.getByRole("link", { name: "Choose one thing ›" })).toHaveAttribute("href", "/plan");
    expect(main.querySelector("button")).toBeNull();
    expect(screen.getByText("All habits due today have a check-in.", { selector: "[data-testid='anytime'] p" })).toBeInTheDocument();
    const details = screen.getByText("Done today (1)").closest("details");
    expect(details).not.toHaveAttribute("open");
    expect(screen.getByRole("link", { name: "Review last week" })).toHaveAttribute("href", "/review?week=2026-11-16");
    expect(screen.getByTestId("still-open")).toHaveTextContent("Today's note");
    expect(screen.getByRole("button", { name: "Open" })).toBeInTheDocument();
    expect(screen.queryByTestId("active-reset")).not.toBeInTheDocument();
    expect(screen.getByText("0 blocks · 0 habits to check in")).toBeInTheDocument();
    // Empty states carry exactly one action; on Today it stays secondary so nothing competes with a check-in.
    expect(primaries()).toEqual([]);
    expect(screen.getByRole("link", { name: "Plan a block" })).toHaveClass("btn");
  });

  it("says so when nothing is waiting", async () => {
    renderToday(quiet);
    const open = await screen.findByTestId("still-open");
    expect(open).toHaveTextContent("Nothing is waiting for a check-in.");
    expect(screen.getByText("all clear")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Write one" })).toBeInTheDocument();
    expect(screen.getByText("No habits are due today.")).toBeInTheDocument();
  });

  it("adds a glance at tomorrow inside Still open once the day is closed (D74)", async () => {
    renderToday({ ...base, nowMinute: 20 * 60, dayClosedAt: "2026-11-26T19:30:00.000Z" }, (url) => (url.includes("/api/plan/week") ? { from: "2026-11-23", to: "2026-11-29", today: "2026-11-26", days: [{ date: "2026-11-27", blocks: { planned: 2, done: 0, skipped: 0 }, main: { title: "Send the draft", completed: false }, due: 1 }] } : undefined));
    const tomorrow = await screen.findByTestId("tomorrow");
    expect(screen.getByTestId("still-open")).toContainElement(tomorrow);
    expect(tomorrow).toHaveTextContent("Tomorrow: 2 blocks · main commitment: Send the draft · 1 task due");
    expect(screen.getByRole("link", { name: "Plan tomorrow" })).toHaveAttribute("href", "/plan?date=2026-11-27");
    // Before closing, the evening offers the flow instead of a separate tomorrow card.
    expect(screen.queryByTestId("close-day-start")).not.toBeInTheDocument();
  });

  it("never asks for a backup on Today, however old the workspace is (D57 overturned)", async () => {
    renderToday(quiet, () => ({ habits: [{ ...privateHabit, createdAt: "2026-01-01T10:00:00.000Z" }] }));
    await screen.findByTestId("still-open");
    expect(screen.queryByText(/backup/i)).not.toBeInTheDocument();
  });

  it("shows the welcome card when the account has no habits at all", async () => {
    renderToday(quiet, () => ({ habits: [] }));
    expect(await screen.findByTestId("welcome")).toHaveTextContent("How Thread works");
    expect(primaries()).toEqual(["Create your first habit"]);
  });

  it("opens the morning pass once per day; while it is open it owns the primary, and skipping leaves no trace but a device memo", async () => {
    localStorage.clear();
    renderToday(base, (url) => (url.includes("/api/tasks") ? { tasks: [] } : undefined));
    const pass = await screen.findByTestId("morning-pass");
    // A main commitment exists, so the pass starts at step 2.
    expect(pass).toHaveTextContent("When will you do it?");
    expect(primaries()).toEqual(["Add the block"]);
    fireEvent.click(screen.getByRole("button", { name: "Skip today" }));
    await waitFor(() => expect(screen.queryByTestId("morning-pass")).not.toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem("thread.morningPass") ?? "{}")).toEqual({ date: "2026-11-26", state: "skipped" });
    expect(primaries()).toEqual(["Kept my rule"]);
    const calls = (globalThis.fetch as unknown as { mock: { calls: Array<[RequestInfo | URL, RequestInit | undefined]> } }).mock.calls;
    expect(calls.some(([u, init]) => String(u).includes("/api/plan") && init?.method && init.method !== "GET")).toBe(false);
  });

  it("walks Close the day: leaving habits not logged writes nothing, tasks move to tomorrow, and the day closes explicitly", async () => {
    renderToday(base, (url) => (url.includes("/api/tasks") ? { tasks: [] } : undefined));
    fireEvent.click(await screen.findByTestId("close-day-start"));
    const flow = await screen.findByTestId("close-day");
    expect(flow).toHaveTextContent("Open check-ins");
    expect(primaries()).toEqual(["Leave the rest not logged"]);
    fireEvent.click(within(flow).getByRole("button", { name: "Leave the rest not logged" }));
    expect(flow).toHaveTextContent("Open tasks");
    expect(flow).toHaveTextContent("Call the dentist");
    fireEvent.click(within(flow).getByRole("button", { name: "Tomorrow" }));
    fireEvent.click(within(flow).getByRole("button", { name: /Keep the rest as they are|^Next$/ }));
    expect(flow).toHaveTextContent("Tomorrow's main commitment");
    fireEvent.click(within(flow).getByRole("button", { name: "Skip" }));
    expect(flow).toHaveTextContent("One sentence for the journal");
    fireEvent.click(within(flow).getByRole("button", { name: "Close without a note" }));
    const calls = (globalThis.fetch as unknown as { mock: { calls: Array<[RequestInfo | URL, RequestInit | undefined]> } }).mock.calls;
    await waitFor(() => expect(calls.some(([u, init]) => String(u).includes("/api/plan/2026-11-26/close") && init?.method === "POST")).toBe(true));
    const taskCall = calls.find(([u, init]) => String(u).includes("/api/tasks/t9") && init?.method === "PUT");
    expect(JSON.parse(String(taskCall?.[1]?.body))).toEqual({ dueDate: "2026-11-27" });
    expect(calls.some(([u]) => String(u).includes("/api/checkins"))).toBe(false);
  });

  it("shows the closed day with what stayed open and a way to reopen", async () => {
    localStorage.clear();
    renderToday({ ...base, dayClosedAt: "2026-11-26T20:30:00.000Z" }, (url) => (url.includes("/api/plan/week") ? { from: "2026-11-23", to: "2026-11-29", today: "2026-11-26", days: [] } : undefined));
    const open = await screen.findByTestId("still-open");
    expect(screen.getByText("Day closed.")).toBeInTheDocument();
    expect(open).toHaveTextContent("What stayed open when you closed the day:");
    expect(open).toHaveTextContent("Focus – not checked in · stays not logged");
    expect(screen.getByRole("button", { name: "Reopen the day" })).toBeInTheDocument();
    expect(screen.queryByTestId("close-day-start")).not.toBeInTheDocument();
    expect(screen.queryByTestId("morning-pass")).not.toBeInTheDocument();
  });
});
