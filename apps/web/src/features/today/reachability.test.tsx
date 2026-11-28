import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TodayDto } from "@thread/core";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { TodayPage } from "./TodayPage";

/**
 * Reachability (implementation plan, Phase C3): every core action is one tap away from Today.
 * This test renders a normal day and checks that each action's control is on the page, enabled, without opening anything first.
 */
const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

const period = (kind: "quit" | "build") => ({
  key: "day:2026-11-26",
  scope: "day" as const,
  start: "2026-11-26",
  end: "2026-11-26",
  closed: false,
  state: "pending" as const,
  ruleVersion: 1,
  entryIds: [],
  hasLateEntries: false,
  progress: kind === "quit" ? { kind: "quit" as const, kept: false, broke: false } : { kind: "build" as const, measure: "boolean" as const, unit: null, value: 0, minimum: 1, target: 1, skipped: false },
});

const habitBase = {
  isPrivate: false,
  displayLabel: null,
  masked: false,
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
  streaks: { participation: 0, full: 0, bestParticipation: 0, bestFull: 0 },
  today: "2026-11-26",
  pausedUntil: null,
};

const quit = { ...habitBase, id: "h-quit", kind: "quit" as const, name: "Focus", current: period("quit") };
const read = { ...habitBase, id: "h-read", kind: "build" as const, name: "Read", rule: { kind: "build" as const, action: "read", schedule: { type: "daily" as const }, measure: { type: "boolean" as const } }, current: period("build") };

const data: TodayDto = {
  date: "2026-11-26",
  nowMinute: 600,
  items: [
    { habit: quit, entries: [] },
    { habit: read, entries: [] },
  ],
  activeResets: [],
  mainCommitment: { localDate: "2026-11-26", mainTaskId: null, mainText: "Finish the draft", completedAt: null, closedAt: null, hardHabitId: null, updatedAt: "", mainTask: null, title: "Finish the draft" },
  nextBlock: null,
  blocks: [{ id: "b1", localDate: "2026-11-26", startMinute: 540, durationMin: 120, title: "Deep work", taskId: null, habitId: null, note: null, status: "planned", startedAt: null, completedAt: null, createdAt: "", updatedAt: "", task: null, habit: null }],
  blocksLeft: 1,
  journalNoteId: null,
  dueTasks: [{ id: "t1", projectId: null, title: "Call the dentist", notes: null, status: "open", dueDate: "2026-11-26", sortOrder: 0, habitId: null, noteId: null, createdAt: "", updatedAt: "", completedAt: null, deletedAt: null }],
  reviewNudge: null,
  blocks_: undefined,
  yesterdayUnlogged: [],
  pausesEnding: [],
  dayClosedAt: null,
  hardHabitId: null,
} as unknown as TodayDto;

beforeEach(() => localStorage.setItem("thread.morningPass", JSON.stringify({ date: "2026-11-26", state: "done" })));
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("reachability from Today", () => {
  it("offers every core action as one enabled control on the page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("/api/today") ? data : { habits: [quit, read] };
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
    render(<TodayPage />, { wrapper });
    await screen.findByTestId("anytime");

    const oneTap: Array<[string, () => HTMLElement]> = [
      ["check in (quit)", () => screen.getByRole("button", { name: "Kept my rule" })],
      ["check in (build)", () => screen.getByRole("button", { name: "Done today" })],
      ["complete a task", () => screen.getByLabelText("Done: Call the dentist")],
      ["start a block", () => screen.getByRole("button", { name: "Start" })],
      ["finish the main commitment", () => screen.getAllByRole("button", { name: "Done" })[0]!],
      ["create a note (today's journal)", () => screen.getByRole("button", { name: "Write one" })],
      ["open the reset plan", () => screen.getByRole("button", { name: "Need a reset?" })],
      ["log an urge", () => screen.getByRole("button", { name: "Urge already passed?" })],
      ["close the day", () => screen.getByTestId("close-day-start")],
    ];
    for (const [name, find] of oneTap) {
      const el = find();
      expect(el, name).toBeInTheDocument();
      expect(el, name).toBeEnabled();
      // Not hidden behind a disclosure or menu: the control is not inside a closed <details>.
      expect(el.closest("details:not([open])"), `${name} is behind a disclosure`).toBeNull();
    }
  });
});
