import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { HabitDto } from "@thread/core";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { AfterLapse } from "./AfterLapse";
import { LAPSE_COPY, LAPSE_QUESTION } from "./copy";
import { ResetSheet } from "./ResetSheet";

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

const habit: HabitDto = {
  id: "h1",
  kind: "quit",
  name: "Porn-free",
  isPrivate: true,
  displayLabel: "Focus",
  masked: false,
  sortOrder: 0,
  createdAt: "2026-11-20T10:00:00.000Z",
  archivedAt: null,
  rule: { kind: "quit", statement: "No porn", breakDefinition: "Opening it on purpose" },
  ruleVersion: 1,
  ruleEffectiveFrom: "2026-11-20",
  sentence: "No porn.",
  reason: "I want my attention and my evenings back",
  alternatives: ["Put the phone down and leave the room", "Go for a walk"],
  sourceNoteId: null,
  linkedTaskId: null,
  streaks: { participation: 7, full: 7, bestParticipation: 23, bestFull: 23 },
  current: null,
  today: "2026-11-26",
  pausedUntil: null,
};

describe("ResetSheet", () => {
  it("shows the reason, the pre-chosen action and the two honest exits", () => {
    wrap(
      <ResetSheet
        habit={habit}
        session={{ id: "s1", habitId: "h1", localDate: "2026-11-26", startedAt: "2026-11-26T12:00:00.000Z", chosenAction: "Put the phone down and leave the room", endedAt: null, outcome: null }}
        onClose={() => {}}
      />,
    );
    expect(screen.getByRole("dialog", { name: "Reset plan" })).toBeInTheDocument();
    expect(screen.getByText("“I want my attention and my evenings back”")).toBeInTheDocument();
    expect(screen.getByText("Put the phone down and leave the room")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Do it now · 10 minutes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Urge passed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log a lapse" })).toBeInTheDocument();
    expect(screen.getByText(/An urge is not a lapse/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/dopamine|hormone|purity|clean|shame/i);
  });
});

describe("AfterLapse", () => {
  it("states the reset plainly and asks exactly one optional question", () => {
    wrap(
      <AfterLapse
        entry={{
          id: "c1",
          habitId: "h1",
          clientEntryId: "x",
          entryType: "quit_broke",
          localDate: "2026-11-26",
          value: null,
          note: null,
          nextAction: null,
          recordedAt: "2026-11-26T12:00:00.000Z",
          isLate: false,
          editedAt: null,
          deletedAt: null,
        }}
        alternatives={["Go for a walk"]}
      />,
    );
    expect(screen.getByText(LAPSE_COPY)).toBeInTheDocument();
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByLabelText(LAPSE_QUESTION)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
