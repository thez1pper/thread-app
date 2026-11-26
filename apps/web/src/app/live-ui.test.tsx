// Live UI check: renders every route of the real app against the running API (dev identity) in jsdom,
// waits for the data, and asserts: no error banner, constant document title, no serious/critical axe violations.
// Hermetic `npm test` skips it. Run:  LIVE_API=http://localhost:8787 npx vitest run apps/web/src/app/live-ui.test.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuthContext, type AuthClient } from "../auth/AuthContext";
import { APP_TITLE } from "./AppShell";
import { routes } from "./router";

const API = process.env.LIVE_API ?? "";
const realFetch = globalThis.fetch;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe.skipIf(!API)("live UI against the running API", () => {
  let token = "";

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

  const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => token, signOut: async () => {} };

  function open(path: string) {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter(routes, { initialEntries: [path] });
    return render(
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>
          <RouterProvider router={router} />
        </AuthContext.Provider>
      </QueryClientProvider>,
    );
  }

  async function checkPage(path: string, heading: RegExp) {
    const view = open(path);
    expect(await screen.findByRole("heading", { level: 1, name: heading }, { timeout: 15_000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryAllByText(/^Loading/)).toHaveLength(0), { timeout: 15_000 });
    expect(Array.from(document.querySelectorAll(".banner-danger")).map((b) => b.textContent)).toEqual([]);
    expect(document.title).toBe(APP_TITLE);
    const results = await axe.run(view.container, { rules: { "color-contrast": { enabled: false } } });
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id} – ${v.help}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    view.unmount();
  }

  const pages: Array<[string, RegExp]> = [
    ["/today", /^Today$/],
    ["/habits", /^Habits$/],
    ["/habits/new", /^New habit$/],
    ["/notebook", /^Notebook$/],
    ["/plan", /^Plan$/],
    ["/review", /^Weekly review$/],
    ["/search?q=e2e", /^Search$/],
    ["/settings", /^Settings$/],
  ];
  for (const [path, heading] of pages) {
    it(`renders ${path} with live data, no error banner, no serious a11y violations`, { timeout: 30_000 }, async () => {
      await checkPage(path, heading);
    });
  }

  it("renders a habit page and a note page when they exist", { timeout: 60_000 }, async () => {
    const headers = { authorization: `Bearer ${token}` };
    const { habits } = (await (await globalThis.fetch("/api/habits?includeArchived=1", { headers })).json()) as { habits: Array<{ id: string; name: string }> };
    if (habits[0]) await checkPage(`/habits/${habits[0].id}`, new RegExp(`^${escapeRe(habits[0].name)}$`));
    const { notes } = (await (await globalThis.fetch("/api/notes", { headers })).json()) as { notes: Array<{ id: string }> };
    if (notes[0]) await checkPage(`/notebook/${notes[0].id}`, /^Notebook$/);
  });
});
