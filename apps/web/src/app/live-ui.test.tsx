// Live UI check: renders every route of the real app against the running API (dev identity) in jsdom,
// drives the main interactions, and asserts: no error banner, no console errors or React warnings,
// constant document title, no serious/critical axe violations.
// Hermetic `npm test` skips it. Run:  npm run test:live   (API on http://localhost:8787)
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within, type RenderResult } from "@testing-library/react";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider, type DataRouter } from "react-router";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../auth/AuthContext";
import { APP_TITLE } from "./AppShell";
import { routes } from "./router";

const API = process.env.LIVE_API ?? "";
const realFetch = globalThis.fetch;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// jsdom cannot draw; axe's contrast rule probes a canvas and jsdom reports that once per run.
const IGNORED_CONSOLE = [/Not implemented: HTMLCanvasElement/];

describe.skipIf(!API)("live UI against the running API", () => {
  let token = "";
  let consoleOutput: string[] = [];
  const headers = () => ({ authorization: `Bearer ${token}`, "content-type": "application/json" });

  beforeAll(async () => {
    const res = await realFetch(`${API}/dev/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ user: "owner" }) });
    if (!res.ok) throw new Error(`dev token unavailable: ${res.status}`);
    token = ((await res.json()) as { token: string }).token;
    // The client builds relative URLs; point them at the live API.
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => realFetch(typeof input === "string" && input.startsWith("/") ? `${API}${input}` : input, init)) as typeof fetch;
  });
  afterAll(() => {
    globalThis.fetch = realFetch;
  });
  beforeEach(() => {
    consoleOutput = [];
    const record = (level: string) => (...args: unknown[]) => {
      const text = args.map((a) => (a instanceof Error ? a.message : String(a))).join(" ");
      if (!IGNORED_CONSOLE.some((re) => re.test(text))) consoleOutput.push(`${level}: ${text.slice(0, 300)}`);
    };
    vi.spyOn(console, "error").mockImplementation(record("error"));
    vi.spyOn(console, "warn").mockImplementation(record("warn"));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => token, signOut: async () => {} };

  function open(path: string): { view: RenderResult; router: DataRouter } {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    const view = render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </QueryClientProvider>,
    );
    return { view, router };
  }

  async function settled() {
    await waitFor(() => expect(screen.queryAllByText(/^Loading/)).toHaveLength(0), { timeout: 15_000 });
  }

  async function assertClean(view: RenderResult) {
    await settled();
    expect(Array.from(document.querySelectorAll(".banner-danger")).map((b) => b.textContent)).toEqual([]);
    expect(document.title).toBe(APP_TITLE);
    expect(consoleOutput).toEqual([]);
    const results = await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id} – ${v.help}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  }

  async function checkPage(path: string, heading: RegExp, interact?: (view: RenderResult, router: DataRouter) => Promise<void>) {
    const { view, router } = open(path);
    expect(await screen.findByRole("heading", { level: 1, name: heading }, { timeout: 15_000 })).toBeInTheDocument();
    await assertClean(view);
    if (interact) {
      await interact(view, router);
      await assertClean(view);
    }
    view.unmount();
  }

  it("Today: journal button, quick actions and the day summary", { timeout: 30_000 }, async () => {
    await checkPage("/today", /^Today$/, async () => {
      expect(screen.getByTestId("still-open")).toBeInTheDocument();
      // One primary control at most on a normal day (D60); the welcome card's primary only exists without habits.
      expect(document.querySelectorAll(".btn-primary").length).toBeLessThanOrEqual(1);
      expect(screen.getByRole("link", { name: "Weekly review ›" })).toBeInTheDocument();
      // Shortcut help opens and closes without touching the page.
      fireEvent.keyDown(window, { key: "?" });
      expect(await screen.findByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });
  });

  it("Habits: list, archive toggle and reorder mode", { timeout: 30_000 }, async () => {
    await checkPage("/habits", /^Habits$/, async () => {
      fireEvent.click(screen.getByRole("button", { name: "Show" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Hide" })).toBeInTheDocument());
      const reorder = screen.queryByRole("button", { name: "Reorder" });
      if (reorder) {
        fireEvent.click(reorder);
        expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Done" }));
      }
    });
  });

  it("New habit: template → rule form → confirmation step, nothing saved", { timeout: 30_000 }, async () => {
    await checkPage("/habits/new", /^New habit$/, async () => {
      fireEvent.click(screen.getByRole("button", { name: /Walk 20 minutes/ }));
      expect(await screen.findByLabelText("Name")).toHaveValue("Walk");
      fireEvent.click(screen.getByRole("button", { name: "Next: what counts" }));
      expect(await screen.findByRole("button", { name: "Save habit" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      fireEvent.click(screen.getByRole("button", { name: "Change type" }));
      expect(await screen.findByText("Or start from an example")).toBeInTheDocument();
      // Private preset path renders and comes back.
      fireEvent.click(screen.getByRole("button", { name: /Private commitment/ }));
      expect(await screen.findByText(/Private commitment · a customizable personal rule/)).toBeInTheDocument();
    });
  });

  it("Notebook: create a note, type, see it saved, filter, then delete it", { timeout: 45_000 }, async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await checkPage("/notebook", /^Notebook$/, async (_view, router) => {
      fireEvent.click(screen.getByRole("button", { name: "+ New note" }));
      const box = await screen.findByLabelText("Note text", {}, { timeout: 15_000 });
      fireEvent.change(box, { target: { value: "E2E live note – delete me" } });
      await waitFor(() => expect(screen.getByText("Saved")).toBeInTheDocument(), { timeout: 15_000 });
      fireEvent.click(screen.getByText("Turn into…")); // the menu opens; the note is no longer empty
      expect(screen.getByRole("button", { name: "Make this a habit" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Plan a block" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      // Back on the list: editor gone, the note gone from the list, and never a "Not found" flash.
      await waitFor(() => expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument(), { timeout: 15_000 });
      await waitFor(() => expect(screen.queryByText("E2E live note – delete me")).not.toBeInTheDocument(), { timeout: 15_000 });
      await waitFor(() => expect(router.state.location.pathname).toBe("/notebook"), { timeout: 15_000 });
      // The router state settles before React commits the list view; wait for the placeholder instead of asserting at once.
      expect(await screen.findByText("Select a note or create a new one.", {}, { timeout: 15_000 })).toBeInTheDocument();
    });
  });

  it("Plan: week strip navigation, block form, task form", { timeout: 30_000 }, async () => {
    await checkPage("/plan", /^Plan$/, async () => {
      const days = await screen.findAllByRole("button", { name: /blocks done, \d+ due$/ }, { timeout: 15_000 });
      expect(days).toHaveLength(7);
      const firstLabel = days[0]!.getAttribute("aria-label")!;
      fireEvent.click(days[0]!);
      // The strip must stay mounted while the week reloads (same node, pressed state flips).
      await waitFor(() => expect(screen.getByRole("button", { name: firstLabel })).toHaveAttribute("aria-pressed", "true"));
      expect(screen.getByRole("button", { name: firstLabel })).toBe(days[0]);
      await settled(); // the day view reloads for the picked date
      // Copy day lives inside the add-block panel (D64); the panel is the only place with a primary control.
      // Primary controls on Plan are submit buttons of open forms only, one per form (the commitment form counts).
      const onePrimaryPerForm = () => {
        const primaries = Array.from(document.querySelectorAll(".btn-primary"));
        expect(primaries.every((b) => b.closest("form") !== null)).toBe(true);
        expect(new Set(primaries.map((b) => b.closest("form"))).size).toBe(primaries.length);
        return primaries.length;
      };
      expect(screen.queryByRole("button", { name: "Copy day…" })).not.toBeInTheDocument();
      const beforeOpen = onePrimaryPerForm();
      fireEvent.click(await screen.findByRole("button", { name: "+ Add block" }, { timeout: 15_000 }));
      expect(await screen.findByLabelText("Title")).toBeInTheDocument();
      expect(onePrimaryPerForm()).toBe(beforeOpen + 1);
      fireEvent.click(screen.getByRole("button", { name: "Copy day…" }));
      expect(await screen.findByLabelText("Copy blocks from")).toBeInTheDocument();
      await settled();
      fireEvent.click(within(screen.getByTestId("copy-day")).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByTestId("copy-day")).not.toBeInTheDocument());
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByRole("button", { name: "Add project" })).toBeInTheDocument();
      expect(onePrimaryPerForm()).toBe(beforeOpen);
    });
  });

  it("Weekly review: navigation and the change form", { timeout: 30_000 }, async () => {
    await checkPage("/review", /^Weekly review$/, async () => {
      fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
      await settled();
      // A reviewed week opens on its summary; the session is reachable through "Edit this review".
      const edit = screen.queryByRole("button", { name: "Edit this review" });
      if (edit) fireEvent.click(edit);
      fireEvent.click(await screen.findByRole("button", { name: "Next: last week's change" }));
      fireEvent.click(screen.getByRole("button", { name: "Next: the obstacle" }));
      expect(screen.getByLabelText("Recurring obstacle")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /Next: one change|No obstacle this week – next/ }));
      fireEvent.click(screen.getByRole("radio", { name: "Block next week" }));
      expect(screen.getByLabelText("Day")).toBeInTheDocument();
      const showPrivate = screen.queryByRole("button", { name: /Show \d+ private/ });
      if (showPrivate) {
        fireEvent.click(showPrivate);
        await settled();
        expect(screen.getByRole("button", { name: "Hide private habits" })).toBeInTheDocument();
      }
    });
  });

  it("Command palette: opens with Ctrl+K, searches, parses a command, closes with Escape", { timeout: 30_000 }, async () => {
    await checkPage("/today", /^Today$/, async () => {
      fireEvent.keyDown(window, { key: "k", ctrlKey: true });
      const input = await screen.findByLabelText("Search or type a command");
      fireEvent.change(input, { target: { value: "e2e" } });
      await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(0), { timeout: 10_000 });
      fireEvent.change(input, { target: { value: "task Write the report tomorrow #Work" } });
      expect(screen.getByRole("option", { name: /Add task “Write the report” due .* in #Work/ })).toBeInTheDocument();
      fireEvent.keyDown(input, { key: "Escape" });
      await waitFor(() => expect(screen.queryByLabelText("Search or type a command")).not.toBeInTheDocument());
    });
  });

  it("Settings: form, data section, shortcuts and account", { timeout: 30_000 }, async () => {
    await checkPage("/settings", /^Settings$/, async () => {
      expect(screen.getByLabelText("Planning time zone")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      expect(screen.getByText("Keyboard shortcuts")).toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: "Sign out" }).length).toBeGreaterThan(0);
    });
  });

  it("Habit page: backfill, pause form, connections; note page: links", { timeout: 60_000 }, async () => {
    const { habits } = (await (await globalThis.fetch("/api/habits", { headers: headers() })).json()) as { habits: Array<{ id: string; name: string; kind: string }> };
    const habit = habits[0];
    if (habit) {
      const full = (await (await globalThis.fetch(`/api/habits/${habit.id}`, { headers: headers() })).json()) as { name: string };
      await checkPage(`/habits/${habit.id}`, new RegExp(`^${escapeRe(full.name)}$`), async () => {
        const backfill = screen.queryByRole("button", { name: "Log a past day" });
        if (backfill) {
          fireEvent.click(backfill);
          expect(await screen.findByLabelText("Past day")).toBeInTheDocument();
          fireEvent.click(screen.getByRole("button", { name: "Close" }));
        }
        fireEvent.click(screen.getByRole("button", { name: "+ Pause" }));
        const form = await screen.findByRole("form", { name: "New pause" });
        expect(within(form).getByLabelText("From")).toBeInTheDocument();
        fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
        expect(screen.getByText("Connections")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "+ New note" })).toBeInTheDocument();
      });
    }
    const { notes } = (await (await globalThis.fetch("/api/notes", { headers: headers() })).json()) as { notes: Array<{ id: string }> };
    if (notes[0]) {
      await checkPage(`/notebook/${notes[0].id}`, /^Notebook$/, async () => {
        expect(await screen.findByLabelText("Note text", {}, { timeout: 15_000 })).toBeInTheDocument();
        expect(screen.getByLabelText("Belongs to habit")).toBeInTheDocument();
      });
    }
  });

  it("Welcome: the introduction renders and steps forward without saving anything", { timeout: 30_000 }, async () => {
    await checkPage("/welcome", /^Welcome to Thread$/, async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(await screen.findByRole("heading", { level: 1, name: "Your first rule" })).toBeInTheDocument();
      expect(screen.getByTestId("welcome-templates")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(await screen.findByRole("heading", { level: 1, name: "Welcome to Thread" })).toBeInTheDocument();
    });
  });

  it("Unknown routes land on Today", { timeout: 30_000 }, async () => {
    await checkPage("/does-not-exist", /^Today$/);
  });
});
