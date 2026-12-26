import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? "48330");
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? "48329");

export default defineConfig({
  testDir: "tests/phase4-1",
  testMatch: /agent-browser\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  outputDir: "test-results/phase-4-1/playwright-artifacts",
  reporter: [
    ["list"],
    ["json", { outputFile: "test-results/phase-4-1/playwright-report.json" }],
  ],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { launchOptions: { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } } : {}),
    serviceWorkers: "block",
    actionTimeout: 20_000,
    trace: "on",
    screenshot: "only-on-failure",
    video: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "node tests/phase4-1/agent-e2e-server.mjs",
    wait: { stdout: /^Phase 4.1 agent E2E server ready$/m },
    reuseExistingServer: false,
    stdout: "pipe",
    stderr: "pipe",
    timeout: 600_000,
  },
});
