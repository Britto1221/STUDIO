import { defineConfig, devices } from "@playwright/test";

const synthetic = process.env.E2E_LIVE !== "1";
const PORT = Number(process.env.E2E_PORT ?? (synthetic ? 48330 : 3100));
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 48329);
// All browser projects share one mock Supabase process backed by PGlite (one connection).
// One worker keeps database work sequential and removes contention. Reports and artifacts go
// to a dedicated directory so recovered evidence from earlier runs is never overwritten.
const REPORT_DIR = process.env.E2E_REPORT_DIR ?? "test-results/phase-3c1-baseline";
if (synthetic) Object.assign(process.env, {
  E2E_LOCAL_LAYOUT: "1",
  E2E_GEMINI: "0",
  E2E_LIVE_ISOLATION: "0",
  E2E_TEST_EMAIL: "studio@example.test",
  E2E_TEST_PASSWORD: "studio-k-test-pass",
  E2E_PORT: String(PORT),
  E2E_MOCK_PORT: String(MOCK_PORT),
});

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: synthetic ? 1 : undefined,
  retries: 0,
  outputDir: `${REPORT_DIR}/artifacts`,
  reporter: [
    ["list"],
    ["json", { outputFile: `${REPORT_DIR}/report.json` }],
    ["html", { outputFolder: `${REPORT_DIR}/html-report`, open: "never" }],
  ],
  use: {
    baseURL: `http://${synthetic ? "127.0.0.1" : "localhost"}:${PORT}`,
    ...(synthetic && process.env.STUDIO_CHROMIUM_EXECUTABLE ? { launchOptions: { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } } : {}),
    serviceWorkers: synthetic ? "block" : "allow",
    actionTimeout: 15_000,
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: synthetic ? {
    command: "node tests/e2e/synthetic-server.mjs",
    wait: { stdout: /^Synthetic Studio instance verified$/m },
    reuseExistingServer: false,
    stdout: "pipe",
    timeout: 600_000,
  } : process.env.E2E_EXISTING_SERVER === "1" ? undefined : {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
