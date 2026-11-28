import { test, type Page } from "@playwright/test";
import { api, assertClean, capture, ensureSignedIn, settled, setWidth, signIn, uuid, WIDTHS, writeReport } from "./lib";

/**
 * Screens × states × widths. The e2e API starts with an empty database, so the first tests capture the
 * first-run states, then the database is seeded for a normal day, then everything is completed.
 * Offline and error states are produced per screen on top of the normal day.
 */

type Screen = { id: string; path: () => string; heading: RegExp; errorRoute?: string };

const ids: { habit?: string; note?: string; privateHabit?: string; task?: string } = {};

const SCREENS: Screen[] = [
  { id: "today", path: () => "/today", heading: /^Today$/, errorRoute: "**/api/today*" },
  { id: "habits", path: () => "/habits", heading: /^Habits$/, errorRoute: "**/api/habits" },
  { id: "habit-detail", path: () => (ids.habit ? `/habits/${ids.habit}` : "/habits"), heading: /.*/, errorRoute: "**/api/habits/*" },
  { id: "new-habit", path: () => "/habits/new", heading: /^New habit$/ },
  { id: "notebook", path: () => (ids.note ? `/notebook/${ids.note}` : "/notebook"), heading: /^Notebook$/, errorRoute: "**/api/notes*" },
  { id: "plan", path: () => "/plan", heading: /^Plan$/, errorRoute: "**/api/plan*" },
  { id: "review", path: () => "/review", heading: /^Weekly review$/, errorRoute: "**/api/review*" },
  { id: "settings", path: () => "/settings", heading: /^Settings$/, errorRoute: "**/api/settings" },
];

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await ensureSignedIn(page);
  await settled(page);
}

async function shootAll(page: Page, screen: Screen, state: string, hooks: { prepare?: (page: Page) => Promise<void>; cleanup?: (page: Page) => Promise<void> } = {}): Promise<void> {
  for (const width of WIDTHS) {
    await setWidth(page, width);
    await open(page, screen.path());
    if (hooks.prepare) await hooks.prepare(page);
    const record = await capture(page, screen.id, state, width);
    if (hooks.cleanup) await hooks.cleanup(page);
    assertClean(record);
  }
}

test.describe.serial("screens", () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    // axe needs a page from an explicit context (it opens helper pages in the same context).
    const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
    // The morning pass is device-local; the default captures show a day whose pass is done, one state shows the pass itself.
    const today = await api<{ date: string }>("GET", "/api/today");
    await context.addInitScript((date: string) => {
      if (!localStorage.getItem("thread.morningPass")) localStorage.setItem("thread.morningPass", JSON.stringify({ date, state: "done" }));
    }, today.date);
    page = await context.newPage();
    await signIn(page);
  });

  test.afterAll(async () => {
    const summary = writeReport();
    console.log(`e2e report: ${JSON.stringify(summary)}`);
    await page.context().close();
  });

  test("first run: welcome, then empty screens", async () => {
    for (const width of WIDTHS) {
      await setWidth(page, width);
      await open(page, "/today"); // the onboarding gate redirects a fresh workspace to /welcome
      assertClean(await capture(page, "welcome", "first-run", width));
    }
    await api("PUT", "/api/settings", { onboardingDone: true });
    for (const screen of SCREENS) {
      if (screen.id === "habit-detail") continue;
      await shootAll(page, screen, "first-run");
    }
  });

  test("seed normal day", async () => {
    await api("PUT", "/api/settings", { onboardingDone: true }).catch(() => undefined);
    const today = await api<{ date: string; nowMinute: number }>("GET", "/api/today");
    const walk = await api<{ id: string }>("POST", "/api/habits", { name: "Walk", rule: { kind: "build", action: "walk", schedule: { type: "daily" }, measure: { type: "duration", minimum: 10, target: 20 } } });
    const read = await api<{ id: string }>("POST", "/api/habits", { name: "Read", rule: { kind: "build", action: "read", schedule: { type: "weekdays", days: [1, 2, 3, 4, 5] }, measure: { type: "boolean" } } });
    await api("POST", "/api/habits", { name: "Coffee", rule: { kind: "reduce", behavior: "coffees", limit: { measure: "count", max: 2 }, period: "day" } });
    const secret = await api<{ id: string }>("POST", "/api/habits", { name: "No porn", isPrivate: true, displayLabel: "Focus", rule: { kind: "quit", statement: "No porn, on any device.", breakDefinition: "Deliberately opening it." }, reason: "I want my evenings back.", alternatives: ["Cold shower", "Walk around the block", "Call a friend"] });
    ids.habit = walk.id;
    ids.privateHabit = secret.id;
    const project = await api<{ id: string }>("POST", "/api/projects", { name: "Book" });
    const task = await api<{ id: string }>("POST", "/api/tasks", { title: "Finish chapter 3 draft", projectId: project.id, dueDate: today.date });
    await api("POST", "/api/tasks", { title: "Call the dentist", dueDate: today.date });
    await api("POST", "/api/tasks", { title: "Renew passport", dueDate: "2026-11-20" });
    await api("POST", "/api/tasks", { title: "Plan the weekend", projectId: project.id });
    ids.task = task.id;
    await api("PUT", `/api/plan/${today.date}/main`, { taskId: task.id });
    const now = Math.min(today.nowMinute, 1380);
    const at = (m: number) => Math.max(0, Math.min(1380, m));
    await api("POST", "/api/plan/blocks", { localDate: today.date, startMinute: at(now - 180), durationMin: 30, title: "Review pull requests", habitId: null });
    await api("POST", "/api/plan/blocks", { localDate: today.date, startMinute: at(now - 20), durationMin: 60, title: "Writing", taskId: task.id, note: "coffee, laptop closed" });
    await api("POST", "/api/plan/blocks", { localDate: today.date, startMinute: at(now + 90), durationMin: 30, title: "Walk", habitId: walk.id });
    await api("POST", "/api/plan/blocks", { localDate: today.date, startMinute: at(now + 180), durationMin: 45, title: "Read", habitId: read.id });
    const blocks = await api<{ blocks: Array<{ id: string; title: string }> }>("GET", `/api/plan?date=${today.date}`);
    const earlier = blocks.blocks.find((b) => b.title === "Review pull requests");
    if (earlier) await api("PUT", `/api/plan/blocks/${earlier.id}`, { status: "done" });
    const noteId = uuid();
    await api("POST", "/api/notes", { id: noteId, body: "Mornings are dark now and the walk keeps slipping.\n\nMaybe move it to lunch for the winter." });
    ids.note = noteId;
    await api("PUT", `/api/notes/${noteId}/meta`, { habitId: walk.id }).catch(() => undefined);
    await api("PUT", `/api/checkins/${uuid()}`, { habitId: read.id, entryType: "build_done", localDate: today.date });
  });

  test("normal day captures", async () => {
    for (const screen of SCREENS) await shootAll(page, screen, "normal");
  });

  test("rituals: morning pass, close the day, review session", async () => {
    const todayScreen = SCREENS.find((s) => s.id === "today")!;
    const reviewScreen = SCREENS.find((s) => s.id === "review")!;
    // Morning pass: the first visit of the day on this device.
    await shootAll(page, { ...todayScreen, id: "today-morning-pass" }, "normal", {
      prepare: async (p) => {
        // A memo from another day: the init script leaves it alone, and the pass shows for today.
        await p.evaluate(() => localStorage.setItem("thread.morningPass", JSON.stringify({ date: "1970-01-01", state: "done" })));
        await p.reload();
        await ensureSignedIn(p);
        await settled(p);
        await p.getByTestId("morning-pass").waitFor({ state: "visible", timeout: 15_000 });
      },
      cleanup: async (p) => {
        await p.evaluate((date: string) => localStorage.setItem("thread.morningPass", JSON.stringify({ date, state: "done" })), (await api<{ date: string }>("GET", "/api/today")).date);
      },
    });
    // Close the day: the guided flow open at its first step.
    await shootAll(page, { ...todayScreen, id: "today-close-day" }, "normal", {
      prepare: async (p) => {
        await p.getByTestId("close-day-start").click();
        await p.getByTestId("close-day").waitFor({ state: "visible", timeout: 15_000 });
        await p.waitForTimeout(150);
      },
    });
    // Command palette: open over Today with a parsed command in the box.
    await shootAll(page, { ...todayScreen, id: "today-palette" }, "normal", {
      prepare: async (p) => {
        await p.keyboard.press("Control+k");
        const box = p.getByRole("textbox", { name: "Search or type a command" });
        await box.waitFor({ state: "visible", timeout: 15_000 });
        await box.fill("task Report tomorrow 14:00 #Work");
        await p.waitForTimeout(400);
      },
      cleanup: async (p) => {
        await p.keyboard.press("Escape");
      },
    });
    // Review session: the "one change" step with its form.
    await shootAll(page, { ...reviewScreen, id: "review-change-step" }, "normal", {
      prepare: async (p) => {
        const edit = p.getByRole("button", { name: "Edit this review" });
        if (await edit.isVisible().catch(() => false)) await edit.click();
        await p.getByRole("button", { name: "Next: last week's change" }).click();
        await p.getByRole("button", { name: "Next: the obstacle" }).click();
        await p.getByRole("button", { name: /Next: one change|No obstacle this week – next/ }).click();
        await p.getByLabel("One change for next week").waitFor({ state: "visible", timeout: 15_000 });
        await p.waitForTimeout(150);
      },
    });
  });

  test("offline, per screen", async () => {
    for (const screen of SCREENS) {
      await shootAll(page, screen, "offline", {
        prepare: async (p) => {
          await p.context().setOffline(true);
          await p.waitForTimeout(250);
        },
        cleanup: async (p) => p.context().setOffline(false),
      });
      await page.context().setOffline(false);
    }
  });

  test("error, per screen", async () => {
    for (const screen of SCREENS) {
      if (!screen.errorRoute) continue;
      // 422 instead of 500: the app retries server errors with backoff, which only slows the capture; the error state looks the same.
      await page.route(screen.errorRoute, (route) => route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error: "simulated", message: "Simulated server error" }) }));
      await shootAll(page, screen, "error");
      await page.unroute(screen.errorRoute);
    }
  });

  test("everything done", async () => {
    const today = await api<{ date: string; items: Array<{ habit: { id: string; kind: string; rule: { kind: string; measure?: { target?: number } } | null } }>; blocks: Array<{ id: string; status: string }>; dueTasks: Array<{ id: string }> }>("GET", "/api/today");
    for (const item of today.items) {
      const h = item.habit;
      if (h.kind === "quit") await api("PUT", `/api/checkins/${uuid()}`, { habitId: h.id, entryType: "quit_kept", localDate: today.date });
      else if (h.kind === "reduce") await api("PUT", `/api/checkins/${uuid()}`, { habitId: h.id, entryType: "reduce_close", localDate: today.date, value: 1 });
      else if (h.rule?.measure?.target) await api("PUT", `/api/checkins/${uuid()}`, { habitId: h.id, entryType: "build_done", localDate: today.date, value: h.rule.measure.target });
      else await api("PUT", `/api/checkins/${uuid()}`, { habitId: h.id, entryType: "build_done", localDate: today.date }).catch(() => undefined);
    }
    for (const b of today.blocks) if (b.status === "planned" || b.status === "started") await api("PUT", `/api/plan/blocks/${b.id}`, { status: "done" });
    for (const t of today.dueTasks) await api("PUT", `/api/tasks/${t.id}`, { status: "done" });
    await api("POST", `/api/plan/${today.date}/main/complete`).catch(() => undefined);
    for (const screen of SCREENS) await shootAll(page, screen, "all-done");
  });
});
