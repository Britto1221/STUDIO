import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test("LibreChat Frontend-Only — Desktop & Mobile /app Chat, Model/Effort Selection & Streaming", async ({ page }, info) => {
  test.skip(process.env.E2E_LIVE === "1", "Uses isolated local database.");

  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);

  const modelSelect = page.getByLabel("Select model");
  await expect(modelSelect).toBeVisible();
  const effortSelect = page.getByLabel("Select reasoning effort");
  await effortSelect.selectOption("high");

  // Switching to Haiku 5.6 (unsupported: high) falls back to its defaultEffort ("low")
  await modelSelect.selectOption("Haiku 5.6");
  await expect(effortSelect).toHaveValue("low");

  await modelSelect.selectOption("Opus 5.6");
  await effortSelect.selectOption("high");

  await page.getByLabel("Ask Studio").fill("Create a contemporary architectural pavilion");
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByTestId("lc-message-list")).toContainText("Prepared architecture artifact");

  const outDir = join(process.cwd(), "test-results", "librechat-fe");
  mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: join(outDir, `${info.project.name}-chat.png`) });
});
