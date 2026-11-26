import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { HabitDto } from "@thread/core";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { CheckinControls } from "./CheckinControls";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };

function wrap(ui: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>{ui}</AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const base = {
  id: "h1",
  isPrivate: false,
  displayLabel: null,
  masked: false,
  sortOrder: 0,
  createdAt: "2026-11-20T10:00:00.000Z",
  archivedAt: null,
  ruleVersion: 1,
  ruleEffectiveFrom: "2026-11-20",
  reason: null,
  alternatives: [] as string[],
  sourceNoteId: null,
  linkedTaskId: null,
  streaks: { participation: 3, full: 1, bestParticipation: 3, bestFull: 1 },
  today: "2026-11-26",
  pausedUntil: null,
};

describe("CheckinControls", () => {
  it("shows an open measured build habit as pending with minimum and target shortcuts – never as missed", () => {
    const habit: HabitDto = {
      ...base,
      kind: "build",
      name: "Writing",
      rule: { kind: "build", action: "write", schedule: { type: "daily" }, measure: { type: "duration", minimum: 5, target: 20 } },
      sentence: "Every day, write for 20 minutes. 5 minutes is my minimum.",
      current: {
        key: "day:2026-11-26",
        scope: "day",
        start: "2026-11-26",
        end: "2026-11-26",
        closed: false,
        state: "pending",
        ruleVersion: 1,
        progress: { kind: "build", measure: "duration", unit: "min", value: 0, minimum: 5, target: 20, skipped: false },
        entryIds: [],
        hasLateEntries: false,
      },
    };
    wrap(<CheckinControls habit={habit} entries={[]} />);
    expect(screen.getByText("Pending")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+5 min" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+20 min" })).toBeInTheDocument();
    expect(screen.queryByText(/missed/i)).not.toBeInTheDocument();
  });

  it("offers exactly two honest check-ins for a quit habit", () => {
    const habit: HabitDto = {
      ...base,
      kind: "quit",
      name: "Focus",
      rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" },
      sentence: "No porn.",
      current: {
        key: "day:2026-11-26",
        scope: "day",
        start: "2026-11-26",
        end: "2026-11-26",
        closed: false,
        state: "pending",
        ruleVersion: 1,
        progress: { kind: "quit", kept: false, broke: false },
        entryIds: [],
        hasLateEntries: false,
      },
    };
    wrap(<CheckinControls habit={habit} entries={[]} />);
    expect(screen.getByRole("button", { name: "Kept my rule" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Broke my rule" })).toBeInTheDocument();
    expect(screen.getByText("Not checked in yet")).toBeInTheDocument();
  });

  it("says when a habit is not scheduled today", () => {
    const habit: HabitDto = { ...base, kind: "build", name: "Writing", rule: null, sentence: null, current: null };
    wrap(<CheckinControls habit={habit} entries={[]} />);
    expect(screen.getByText("Not scheduled today.")).toBeInTheDocument();
  });
});
