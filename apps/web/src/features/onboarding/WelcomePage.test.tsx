import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthClient } from "../../auth/AuthContext";
import { WelcomePage } from "./WelcomePage";

const auth: AuthClient = { mode: "dev", status: "signed-in", getToken: async () => "t", signOut: vi.fn(async () => {}) };
const settings = { timezone: "Europe/Berlin", weekStart: 1, showPrivateNames: false, onboardingDoneAt: null, dayStartMinute: 0, revision: 1, updatedAt: "2026-11-27T08:00:00.000Z" };

function renderWelcome() {
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  const habits: Array<{ id: string; name: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ method, url, body });
      const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
      if (url.endsWith("/api/habits") && method === "POST") {
        const created = { id: `h${habits.length + 1}`, name: body.name, kind: body.rule.kind };
        habits.push(created);
        return json(created, 201);
      }
      if (url.includes("/api/habits")) return json({ habits });
      if (url.includes("/api/settings") && method === "PUT") return json({ ...settings, ...body, revision: settings.revision + 1 });
      if (url.includes("/api/settings")) return json(settings);
      return json({});
    }),
  );
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter initialEntries={["/welcome"]}>
      <QueryClientProvider client={qc}>
        <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  render(<WelcomePage />, { wrapper });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("WelcomePage", () => {
  it("walks through the four steps: creates the first rule from an example and finishes by stamping the settings", async () => {
    const calls = renderWelcome();
    expect(await screen.findByRole("heading", { level: 1, name: "Welcome to Thread" })).toBeInTheDocument();
    expect(screen.getByText(/never counts as done/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Your first rule" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Use example: Walk 20 minutes" }));
    const post = await waitFor(() => {
      const c = calls.find((x) => x.method === "POST" && x.url.endsWith("/api/habits"));
      expect(c).toBeDefined();
      return c!;
    });
    expect(post.body).toMatchObject({ name: "Walk", rule: { kind: "build", action: "walk", measure: { type: "duration", target: 20, minimum: 10 } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled());
    expect(screen.getByText(/One habit is set up/)).toHaveTextContent("Walk");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Your planning day" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /Continue|Save and continue/ })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /Continue|Save and continue/ }));

    expect(await screen.findByRole("heading", { level: 1, name: "Honest by design" })).toBeInTheDocument();
    expect(screen.getByText(/not encrypted/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Today" }));
    await waitFor(() => {
      const put = calls.find((x) => x.method === "PUT" && x.url.includes("/api/settings"));
      expect(put?.body).toEqual({ onboardingDone: true });
    });
    expect(document.body.textContent).not.toMatch(/shame|purity|dopamine|clean streak/i);
  });

  it("can be skipped from the first step", async () => {
    const calls = renderWelcome();
    const skip = await screen.findByRole("button", { name: "Skip the introduction" });
    await waitFor(() => expect(skip).toBeEnabled());
    fireEvent.click(skip);
    await waitFor(() => expect(calls.some((x) => x.method === "PUT" && x.url.includes("/api/settings") && (x.body as { onboardingDone?: boolean }).onboardingDone === true)).toBe(true));
  });
});
