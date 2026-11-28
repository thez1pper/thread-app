// Lighthouse (mobile, simulated throttling) against the production build served by `vite preview`.
// Measures Today signed in: cold (no HTTP cache, no service worker) and warm (service worker + cache).
// Usage: see docs/qa-report-phase-c.md – build with VITE_AUTH_MODE=dev VITE_ALLOW_DEV_AUTH_IN_BUILD=1, start the API
// in test mode and `vite preview`, then `node scripts/perf-lighthouse.mjs`.
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { startFlow } from "lighthouse";
import puppeteer from "puppeteer-core";

const base = (process.env.PERF_URL ?? "http://localhost:4173").replace(/\/$/, "");
// Playwright's Chromium (installed by `npx playwright install chromium`); the folder name differs between releases.
const candidates = ["chromium-1255/chrome-linux64/chrome", "chromium-1255/chrome-linux/chrome"].map((rel) => path.join(homedir(), ".cache/ms-playwright", rel));
const chrome = process.env.CHROME_PATH ?? candidates.find((c) => existsSync(c)) ?? candidates[0];
const outDir = process.env.PERF_OUT ?? "docs/perf";
const runs = Number(process.env.PERF_RUNS ?? 3);

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage();

// Sign in once through the dev provider's device-local flag (the token itself is never persisted).
await page.goto(`${base}/today`, { waitUntil: "networkidle0" });
await page.evaluate(() => localStorage.setItem("thread.dev.autoSignIn", "owner"));
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector("#main", { timeout: 30_000 });

const metricIds = ["first-contentful-paint", "largest-contentful-paint", "interactive", "total-blocking-time", "speed-index", "cumulative-layout-shift"];
const rows = [];
const details = {};
let flowResult = null;
for (let i = 0; i < runs; i++) {
  const flow = await startFlow(page, { name: `Thread Today, run ${i + 1}` });
  // Cold: Lighthouse clears service workers and caches (default clearStorageTypes); localStorage – the sign-in flag – stays.
  await flow.navigate(`${base}/today`, { name: "Today cold" });
  // Warm: nothing cleared, the service worker registered by the cold run serves the shell.
  await flow.navigate(`${base}/today`, { name: "Today warm", disableStorageReset: true });
  const result = await flow.createFlowResult();
  flowResult = flow;
  for (const step of result.steps) {
    const audits = step.lhr.audits;
    if (i === runs - 1) {
      // Waterfall of the last run: what the page waits for before Today is on screen.
      const items = audits["network-requests"]?.details?.items ?? [];
      details[step.name] = {
        lcpElement: audits["largest-contentful-paint-element"]?.details?.items?.[0]?.items?.[0]?.node?.snippet ?? null,
        requests: items.map((r) => ({ url: r.url.replace(base, ""), start: Math.round(r.networkRequestTime), end: Math.round(r.networkEndTime), kb: Math.round((r.transferSize ?? 0) / 1024), type: r.resourceType })),
      };
    }
    rows.push({
      run: i + 1,
      step: step.name,
      score: Math.round((step.lhr.categories.performance?.score ?? 0) * 100),
      ...Object.fromEntries(metricIds.map((id) => [id, Math.round(audits[id]?.numericValue ?? -1)])),
      transferKb: Math.round((audits["total-byte-weight"]?.numericValue ?? 0) / 1024),
    });
  }
}
await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "lighthouse-today.html"), await flowResult.generateReport());
await writeFile(path.join(outDir, "lighthouse-today.json"), JSON.stringify({ base, chrome, runs, when: new Date().toISOString(), rows, details }, null, 2));

const fmt = (ms) => (ms < 0 ? "–" : ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`);
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
console.log("| step | runs | score (median) | FCP | LCP | TTI | TBT | Speed Index | CLS | transfer |");
console.log("|---|---|---|---|---|---|---|---|---|---|");
for (const name of ["Today cold", "Today warm"]) {
  const r = rows.filter((x) => x.step === name);
  if (r.length === 0) continue;
  const m = (k) => median(r.map((x) => x[k]));
  console.log(`| ${name} | ${r.length} | ${m("score")} | ${fmt(m("first-contentful-paint"))} | ${fmt(m("largest-contentful-paint"))} | ${fmt(m("interactive"))} | ${fmt(m("total-blocking-time"))} | ${fmt(m("speed-index"))} | ${(m("cumulative-layout-shift") / 1).toFixed(3)} | ${m("transferKb")} kB |`);
}
await browser.close();
