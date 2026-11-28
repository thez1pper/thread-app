import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const API = "http://localhost:8788";
/** baseline = before the changes (records only), check = a look during the work (records only), after = the gate (fails on findings). */
export const MODE = process.env.E2E_MODE === "baseline" ? "baseline" : process.env.E2E_MODE === "check" ? "check" : "after";
export const OUT = join("e2e", "output", MODE);

/** Every width from the assignment; E2E_WIDTHS narrows a run (e.g. "375,1024,1440"). */
export const ALL_WIDTHS = [320, 360, 375, 414, 600, 768, 900, 1024, 1280, 1440, 1920];
export const WIDTHS = process.env.E2E_WIDTHS ? process.env.E2E_WIDTHS.split(",").map((w) => Number(w.trim())).filter((w) => Number.isFinite(w) && w > 0) : ALL_WIDTHS;
export const PHONE_MAX = 414;

export type Problem = { kind: "overflow" | "clipped-button" | "touch-target" | "contrast"; detail: string };
export type ShotRecord = { screen: string; state: string; width: number; file: string; problems: Problem[]; axeIncomplete: number };

const records: ShotRecord[] = [];

export function uuid(): string {
  return crypto.randomUUID();
}

// ---- API helpers (seeding runs outside the browser, against the e2e API) ---------------------------

let token: { value: string; fetchedAt: number } | null = null;
/** Dev tokens live 15 minutes; a full gate run takes longer, so the seed helper renews its token after ten. */
const TOKEN_MAX_AGE_MS = 10 * 60_000;

export async function ownerToken(force = false): Promise<string> {
  if (!force && token && Date.now() - token.fetchedAt < TOKEN_MAX_AGE_MS) return token.value;
  const res = await fetch(`${API}/dev/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ user: "owner" }) });
  if (!res.ok) throw new Error(`dev token failed: ${res.status}`);
  token = { value: ((await res.json()) as { token: string }).token, fetchedAt: Date.now() };
  return token.value;
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const send = async (t: string) =>
    fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${t}`, "x-auth-token": t, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let res = await send(await ownerToken());
  if (res.status === 401) res = await send(await ownerToken(true)); // expired between two steps: renew once and retry
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

// ---- Browser helpers ------------------------------------------------------------------------------

/** The dev identity provider keeps its token in memory, so every fresh page signs in once. */
export async function signIn(page: Page): Promise<void> {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Sign in as the owner" });
  await button.waitFor({ state: "visible", timeout: 30_000 });
  await button.click();
  await page.locator("#main").waitFor({ state: "attached", timeout: 30_000 });
}

/** A full navigation drops the in-memory dev token; sign in again whenever the sign-in card shows up. */
export async function ensureSignedIn(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Sign in as the owner" });
  const main = page.locator("#main");
  await Promise.race([button.waitFor({ state: "visible", timeout: 30_000 }), main.waitFor({ state: "attached", timeout: 30_000 })]).catch(() => undefined);
  if (await button.isVisible().catch(() => false)) {
    await button.click();
    await main.waitFor({ state: "attached", timeout: 30_000 });
  }
}

/** Waits until the page stopped loading data: no "Loading…" status left and the network is idle. */
export async function settled(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await expect
    .poll(async () => page.getByText("Loading…", { exact: true }).count(), { timeout: 20_000 })
    .toBe(0)
    .catch(() => undefined);
  // Fonts and layout settle; the dev banner is hidden so captures show the product, not the harness.
  await page.addStyleTag({ content: ".dev-banner{display:none !important}" }).catch(() => undefined);
  await page.waitForTimeout(150);
}

export async function setWidth(page: Page, width: number): Promise<void> {
  await page.setViewportSize({ width, height: width <= PHONE_MAX ? 800 : 960 });
}

// ---- Checks --------------------------------------------------------------------------------------

/** Overflow, clipped buttons and small touch targets, measured in the page. */
export async function layoutProblems(page: Page, width: number): Promise<Problem[]> {
  const problems: Problem[] = [];
  const data = await page.evaluate((phoneMax) => {
    const doc = document.documentElement;
    const docOverflow = doc.scrollWidth > doc.clientWidth + 1 ? doc.scrollWidth - doc.clientWidth : 0;
    const vw = doc.clientWidth;
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
    };
    const describe = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : ""} “${(el.textContent ?? "").trim().slice(0, 40)}”`;
    // Content inside a deliberately scrollable strip (overflow-x: auto) is reachable; only the document itself must not scroll sideways.
    const inScroller = (el: Element) => {
      let cur: HTMLElement | null = el.parentElement;
      while (cur && cur !== document.body) {
        const ox = getComputedStyle(cur).overflowX;
        if (ox === "auto" || ox === "scroll") return true;
        cur = cur.parentElement;
      }
      return false;
    };
    const overflowing: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      if (!visible(el)) continue;
      if (el.closest(".sheet-backdrop, .rowmenu-pop, .overflow-pop, .toast-stack, .visually-hidden")) continue;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 && getComputedStyle(el).position !== "fixed" && !inScroller(el)) overflowing.push(describe(el));
      if (overflowing.length >= 8) break;
    }
    const clipped: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(".btn, button"))) {
      if (!visible(el)) continue;
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) clipped.push(`${describe(el)} (${el.scrollWidth}×${el.scrollHeight} in ${el.clientWidth}×${el.clientHeight})`);
    }
    const small: string[] = [];
    if (vw <= phoneMax) {
      const selector = "button, .btn, [role=button], [role=radio], [role=tab], input, select, textarea, summary, .tab, .navlink, .iconbtn, .note-item, .weekday, .template, .choice, a";
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
        if (!visible(el)) continue;
        if (el.closest(".dev-banner, .visually-hidden, .skip-link")) continue;
        const cs = getComputedStyle(el);
        // Inline text links inside running text are not touch controls; everything laid out as a block or flex item is.
        if (el.tagName === "A" && cs.display === "inline") continue;
        if (el.tagName === "INPUT" && (el as HTMLInputElement).type === "checkbox") {
          const label = el.closest("label");
          const box = (label ?? el).getBoundingClientRect();
          if (box.height < 44 || box.width < 44) small.push(`${describe(label ?? el)} ${Math.round(box.width)}×${Math.round(box.height)}`);
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.height < 44 || r.width < 44) small.push(`${describe(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
    return { docOverflow, overflowing, clipped, small: Array.from(new Set(small)) };
  }, PHONE_MAX);
  if (data.docOverflow > 0) problems.push({ kind: "overflow", detail: `document scrolls horizontally by ${data.docOverflow}px at ${width}` });
  for (const d of data.overflowing) problems.push({ kind: "overflow", detail: `${d} extends past the viewport at ${width}` });
  for (const d of data.clipped) problems.push({ kind: "clipped-button", detail: `${d} at ${width}` });
  for (const d of data.small) problems.push({ kind: "touch-target", detail: `${d} at ${width}` });
  return problems;
}

/**
 * WCAG AA colour contrast. axe runs first; because the translucent surfaces over the gradient mesh leave most
 * nodes "incomplete" for axe, a second pass composites each text node's background itself (ancestor rgba layers
 * over the page background, and over every mesh glow of every time-of-day palette as the worst case) and flags anything under 4.5:1
 * (3:1 for large text). Conservative by design: a real device cannot be darker than the composite.
 */
export async function contrastProblems(page: Page): Promise<{ problems: Problem[]; incomplete: number }> {
  const results = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  const problems: Problem[] = [];
  for (const v of results.violations) {
    for (const n of v.nodes.slice(0, 6)) problems.push({ kind: "contrast", detail: `${n.target.join(" ")} – ${n.failureSummary?.split("\n").slice(1, 2).join(" ").trim() ?? v.help}` });
  }
  const own = await page.evaluate(() => {
    type Rgb = [number, number, number, number];
    const parse = (s: string): Rgb | null => {
      const m = /rgba?\(([^)]+)\)/.exec(s);
      if (!m) return null;
      const parts = m[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
      return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts.length > 3 ? (parts[3] as number) : 1];
    };
    const over = (top: Rgb, under: Rgb): Rgb => {
      const a = top[3];
      return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1];
    };
    const lum = (c: Rgb) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const ratio = (a: Rgb, b: Rgb) => {
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const root = getComputedStyle(document.documentElement);
    const base = parse(root.backgroundColor) ?? [7, 10, 20, 1];
    // Worst case: text over the brightest mesh glow at its full alpha – for every time-of-day palette, not just the
    // one the clock happens to select during the run (the mesh follows data-daypart, D72).
    const html = document.documentElement;
    const currentPart = html.dataset.daypart;
    const glowVars: Rgb[] = [];
    for (const part of ["day", "morning", "evening", "night"]) {
      if (part === "day") delete html.dataset.daypart;
      else html.dataset.daypart = part;
      const cs = getComputedStyle(html);
      for (const v of ["--mesh-1", "--mesh-2", "--mesh-3"]) {
        const c = parse(cs.getPropertyValue(v).trim());
        if (c) glowVars.push(c);
      }
    }
    if (currentPart === undefined) delete html.dataset.daypart;
    else html.dataset.daypart = currentPart;
    const glows = glowVars.length > 0 ? glowVars.map((g) => over(g, base)) : [base];
    const backgrounds = [base, ...glows];
    const out: string[] = [];
    const seen = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent?.trim() ?? "";
      if (text.length < 2) continue;
      const el = node.parentElement;
      if (!el || el.closest(".dev-banner, .visually-hidden, script, style, .toast-stack")) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const color = parse(cs.color);
      if (!color || color[3] === 0) continue;
      // Compose the ancestor backgrounds (rgba layers) top-down over each candidate page background.
      const layers: Rgb[] = [];
      let cur: HTMLElement | null = el;
      while (cur && cur !== document.documentElement) {
        const bg = parse(getComputedStyle(cur).backgroundColor);
        if (bg && bg[3] > 0) layers.unshift(bg);
        cur = cur.parentElement;
      }
      const size = parseFloat(cs.fontSize);
      const weight = Number(cs.fontWeight) || 400;
      const large = size >= 24 || (size >= 18.66 && weight >= 700);
      const need = large ? 3 : 4.5;
      let worst = Infinity;
      for (const bgBase of backgrounds) {
        let bg = bgBase;
        for (const l of layers) bg = over(l, bg);
        const fg = color[3] < 1 ? over(color, bg) : color;
        worst = Math.min(worst, ratio(fg, bg));
      }
      if (worst < need) {
        const key = `${el.tagName}.${(el.className && typeof el.className === "string" ? el.className : "").split(/\s+/).slice(0, 2).join(".")}:${text.slice(0, 24)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(`${key} – ${worst.toFixed(2)}:1 (needs ${need})`);
      }
      if (out.length >= 10) break;
    }
    return out;
  });
  for (const d of own) problems.push({ kind: "contrast", detail: d });
  return { problems, incomplete: results.incomplete.reduce((n, r) => n + r.nodes.length, 0) };
}

// ---- Capture --------------------------------------------------------------------------------------

export async function capture(page: Page, screen: string, state: string, width: number): Promise<ShotRecord> {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, `${screen}--${state}--${width}.jpg`);
  // Phones: the first viewport as the user sees it (dock included), then the whole page without the fixed dock,
  // which would otherwise print in the middle of a long capture.
  if (width <= PHONE_MAX) await page.screenshot({ path: join(OUT, `${screen}--${state}--${width}--fold.jpg`), fullPage: false, type: "jpeg", quality: 82 });
  await page.addStyleTag({ content: ".tabbar{visibility:hidden !important}" });
  await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 82 });
  await page.evaluate(() => {
    for (const s of Array.from(document.querySelectorAll("style"))) if (s.textContent?.includes(".tabbar{visibility:hidden")) s.remove();
  });
  const layout = await layoutProblems(page, width);
  const contrast = await contrastProblems(page);
  const record: ShotRecord = { screen, state, width, file, problems: [...layout, ...contrast.problems], axeIncomplete: contrast.incomplete };
  records.push(record);
  return record;
}

/** Merges this run into the mode's report so partial runs (one width, one screen) keep the rest. */
export function writeReport(): { total: number; withProblems: number; byKind: Record<string, number> } {
  mkdirSync(OUT, { recursive: true });
  const file = join(OUT, "report.json");
  let previous: ShotRecord[] = [];
  if (existsSync(file)) {
    try {
      previous = (JSON.parse(readFileSync(file, "utf8")) as { records?: ShotRecord[] }).records ?? [];
    } catch {
      previous = [];
    }
  }
  const key = (r: ShotRecord) => `${r.screen}|${r.state}|${r.width}`;
  const fresh = new Set(records.map(key));
  const all = [...previous.filter((r) => !fresh.has(key(r))), ...records];
  const byKind: Record<string, number> = {};
  for (const r of all) for (const p of r.problems) byKind[p.kind] = (byKind[p.kind] ?? 0) + 1;
  const summary = { mode: MODE, total: all.length, withProblems: all.filter((r) => r.problems.length > 0).length, byKind, updatedAt: new Date().toISOString() };
  writeFileSync(file, JSON.stringify({ summary, records: all }, null, 2));
  return summary;
}

/** In the "after" mode every capture must be clean; the baseline only records. */
export function assertClean(record: ShotRecord): void {
  if (MODE !== "after") return;
  expect(record.problems.map((p) => `${p.kind}: ${p.detail}`), `${record.screen} / ${record.state} / ${record.width}`).toEqual([]);
}
