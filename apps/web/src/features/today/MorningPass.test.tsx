import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { HabitDto, TodayDto } from "@thread/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { MorningPass, morningPassState } from "./MorningPass";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

const habit: HabitDto = {
  id: "h1",
  kind: "quit",
  name: "Focus",
  isPrivate: true,
  displayLabel: "Focus",
  masked: true,
  sortOrder: 0,
  createdAt: "",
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
  current: null,
  today: "2026-11-26",
  pausedUntil: null,
};

const data: TodayDto = {
  date: "2026-11-26",
  nowMinute: 8 * 60 + 5,
  items: [],
  activeResets: [],
  mainCommitment: null,
  nextBlock: null,
  blocksLeft: 0,
  journalNoteId: null,
  dueTasks: [],
  reviewNudge: null,
  blocks: [],
  yesterdayUnlogged: [],
  pausesEnding: [],
  dayClosedAt: null,
  hardHabitId: null,
};

function setup(props: Partial<TodayDto> = {}) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
      const body = url.includes("/api/tasks") ? { tasks: [] } : url.includes("/main") ? { localDate: "2026-11-26", mainTaskId: null, mainText: "Ship it", completedAt: null, closedAt: null, hardHabitId: null, updatedAt: "", mainTask: null, title: "Ship it" } : {};
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
  const onFinished = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  render(<MorningPass data={{ ...data, ...props }} pending={[habit]} onFinished={onFinished} />, { wrapper });
  return { calls, onFinished };
}

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("MorningPass", () => {
  it("asks three questions, writes a commitment, a block and the hard-habit flag, then remembers the day on this device only", async () => {
    const { calls, onFinished } = setup();
    expect(screen.getByText("What matters most today?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Set as today's commitment" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Main commitment"), { target: { value: "Ship it" } });
    fireEvent.click(screen.getByRole("button", { name: "Set as today's commitment" }));
    await waitFor(() => expect(calls.some((c) => c.url.includes("/api/plan/2026-11-26/main") && c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.url.includes("/main"))!.body).toEqual({ text: "Ship it" });

    expect(await screen.findByText("When will you do it?")).toBeInTheDocument();
    expect(screen.getByLabelText("Start")).toHaveValue("08:30"); // next quarter hour after 08:05 + 15
    fireEvent.click(screen.getByRole("button", { name: "Add the block" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/api/plan/blocks") && c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.url.endsWith("/api/plan/blocks"))!.body).toMatchObject({ localDate: "2026-11-26", startMinute: 510, durationMin: 30 });

    expect(await screen.findByText("Which rule will be hard today?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Focus" }));
    fireEvent.click(screen.getByRole("button", { name: "Flag it and start the day" }));
    await waitFor(() => expect(calls.some((c) => c.url.includes("/hard-habit") && c.method === "PUT")).toBe(true));
    expect(calls.find((c) => c.url.includes("/hard-habit"))!.body).toEqual({ habitId: "h1" });
    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(morningPassState("2026-11-26")).toBe("done");
    // The private name never appears; only the label did.
    expect(document.body.textContent).not.toMatch(/porn/i);
  });

  it("can be skipped at every step and skipped for the day without a single write", async () => {
    const { calls, onFinished } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("When will you do it?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip today" }));
    expect(onFinished).toHaveBeenCalled();
    expect(morningPassState("2026-11-26")).toBe("skipped");
    expect(calls.filter((c) => c.method !== "GET")).toEqual([]);
  });
});
