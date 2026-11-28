import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PlanDayDto, PlanWeekDto } from "@thread/core";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { PlanPage } from "./PlanPage";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

const plan: PlanDayDto = {
  date: "2026-11-26",
  today: "2026-11-26",
  blocks: [
    {
      id: "b2",
      localDate: "2026-11-26",
      startMinute: 1020,
      durationMin: 30,
      title: "Review",
      taskId: null,
      habitId: null,
      note: null,
      status: "planned",
      startedAt: null,
      completedAt: null,
      createdAt: "",
      updatedAt: "",
      task: null,
      habit: null,
    },
    {
      id: "b1",
      localDate: "2026-11-26",
      startMinute: 840,
      durationMin: 90,
      title: "Writing",
      taskId: "t1",
      habitId: "h1",
      note: null,
      status: "started",
      startedAt: "2026-11-26T13:00:00.000Z",
      completedAt: null,
      createdAt: "",
      updatedAt: "",
      task: { id: "t1", projectId: "p1", title: "Finish the draft", notes: null, status: "open", dueDate: null, sortOrder: 0, habitId: "h1", noteId: null, createdAt: "", updatedAt: "", completedAt: null, deletedAt: null },
      habit: { id: "h1", name: "Writing", kind: "build", masked: false },
    },
  ],
  dayPlan: { localDate: "2026-11-26", mainTaskId: "t1", mainText: null, completedAt: null, closedAt: null, hardHabitId: null, updatedAt: "", mainTask: null, title: "Finish the draft" },
  openTasks: [{ id: "t1", projectId: "p1", title: "Finish the draft", notes: null, status: "open", dueDate: "2026-11-28", sortOrder: 0, habitId: "h1", noteId: null, createdAt: "", updatedAt: "", completedAt: null, deletedAt: null }],
  doneTasks: [{ id: "t0", projectId: "p1", title: "Outline chapter 3", notes: null, status: "done", dueDate: null, sortOrder: 0, habitId: null, noteId: null, createdAt: "", updatedAt: "", completedAt: "2026-11-26T09:00:00.000Z", deletedAt: null }],
  projects: [{ id: "p1", name: "Book", sortOrder: 0, createdAt: "", archivedAt: null, openTasks: 1, doneTasks: 2 }],
};

const week: PlanWeekDto = {
  from: "2026-11-23",
  to: "2026-11-29",
  today: "2026-11-26",
  days: [23, 24, 25, 26, 27, 28, 29].map((d) => ({
    date: `2026-11-${d}`,
    blocks: { planned: d === 26 ? 2 : 0, done: 0, skipped: 0 },
    main: d === 26 ? { title: "Finish the draft", completed: false } : null,
    due: d === 28 ? 1 : 0,
  })),
};

afterEach(() => vi.unstubAllGlobals());

describe("PlanPage", () => {
  it("shows the main commitment, blocks with links and status, and projects with tasks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.includes("/api/plan/week") ? week : url.includes("/api/plan") ? plan : url.includes("/api/habits") ? { habits: [] } : {};
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={["/plan?date=2026-11-26"]}>
        <QueryClientProvider client={qc}>
          <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );
    render(<PlanPage />, { wrapper });
    expect(await screen.findByText("Finish the draft", { selector: ".card-title" })).toBeInTheDocument();
    expect(screen.getByText("14:00 – 15:30")).toBeInTheDocument();
    expect(screen.getByText("17:00 – 17:30")).toBeInTheDocument();
    expect(screen.getByText("rule: Writing")).toBeInTheDocument();
    expect(screen.getByText("task: Finish the draft")).toBeInTheDocument();
    expect(screen.getByText("Book")).toBeInTheDocument();
    expect(screen.getByText("1 open · 2 done")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Add block" })).toBeInTheDocument();
    expect(screen.getByLabelText("Done: Finish the draft")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Due date: Finish the draft" })).toHaveTextContent("due Nov 28");
    // Completed tasks are folded away; rare actions sit behind one "⋯" per row (D64).
    const doneToday = screen.getByTestId("done-today");
    expect(doneToday).toHaveTextContent("Done today (1)");
    expect(doneToday).toHaveTextContent("Outline chapter 3");
    expect(doneToday).not.toHaveAttribute("open");
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(2);
    expect(screen.getByLabelText("More for task: Finish the draft").closest("details")).toContainElement(screen.getByRole("button", { name: "Edit task: Finish the draft" }));
    expect(screen.getByLabelText("More for project: Book").closest("details")).toContainElement(screen.getByRole("button", { name: "Rename project Book" }));
    expect(screen.getAllByLabelText(/^More for block: /)).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Drop" })).toBeInTheDocument();
    // The task that is today's Main Commitment is marked as such instead of being shown twice (D65).
    expect(screen.getByText("main commitment", { selector: ".badge" })).toBeInTheDocument();
    // No primary control while no form is open; the add-block form brings exactly one.
    expect(document.querySelectorAll(".btn-primary")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Copy day…" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ Add block" }));
    expect(document.querySelectorAll(".btn-primary")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Copy day…" })).toBeInTheDocument();
    const thursday = await screen.findByRole("button", { name: /Thursday, Nov 26, main: Finish the draft, 0 of 2 blocks done, 0 due/ });
    expect(thursday).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Saturday, Nov 28.*1 due/ })).toHaveAttribute("aria-pressed", "false");
  });
  it("renders the Main Commitment choice as a full-width equal-segment control", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const emptyPlan = { ...plan, openTasks: [], dayPlan: null };
        const body = url.includes("/api/plan/week") ? week : url.includes("/api/plan") ? emptyPlan : url.includes("/api/habits") ? { habits: [] } : {};
        return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={["/plan?date=2026-11-26"]}>
        <QueryClientProvider client={qc}>
          <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
        </QueryClientProvider>
      </MemoryRouter>
    );
    render(<PlanPage />, { wrapper });
    const group = await screen.findByRole("radiogroup", { name: "Commitment type" });
    expect(group).toHaveClass("segmented");
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.getByRole("radio", { name: "Write a line" })).toHaveAttribute("aria-checked", "true");
  });

});
