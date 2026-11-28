import { defineConfig } from "@playwright/test";

/**
 * Visual regression and layout checks (implementation plan, Phase A4).
 * Runs its own API (fresh embedded database) and Vite instance so the captured states are deterministic
 * and never touch the developer's data.
 */
const apiPort = 8788;
const webPort = 5174;

export default defineConfig({
  testDir: "e2e",
  // One serial test walks a screen through all 11 widths; a full pass over the states takes minutes.
  timeout: 1_500_000,
  expect: { timeout: 15_000 },
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  outputDir: "e2e/output/test-results",
  use: {
    baseURL: `http://localhost:${webPort}`,
    headless: true,
    trace: "off",
    video: "off",
    // A single hung step must fail loudly instead of eating the test timeout.
    actionTimeout: 30_000,
    navigationTimeout: 30_000,
  },
  webServer: [
    {
      command: `rm -rf apps/api/.data/e2e && cd apps/api && NODE_ENV=development PORT=${apiPort} WEB_ORIGIN=http://localhost:${webPort} DB_DRIVER=pglite PGLITE_DATA_DIR=.data/e2e AUTH_MODE=test-jwks LOG_LEVEL=warn npx tsx src/index.ts`,
      url: `http://localhost:${apiPort}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `cd apps/web && VITE_AUTH_MODE=dev VITE_DEV_API_TARGET=http://localhost:${apiPort} npx vite --host 127.0.0.1 --port ${webPort} --strictPort --bypass-lock`,
      url: `http://localhost:${webPort}/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
