import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test("Phase 4.3 — General-Purpose 3D Generation, Persistence & Reopening via Studio Chat + Artifacts", async ({
  page,
}) => {
  test.skip(process.env.E2E_LIVE === "1", "Uses isolated local database.");

  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);

  const outDir = join(process.cwd(), "test-results", "general-3d", "vehicle", "phase-4-3");
  mkdirSync(outDir, { recursive: true });

  // Use upstream LibreChat /c/new for persistent artifact generation & reopening
  await page.goto("/c/new");
  const composer = page.locator("textarea#prompt-textarea, form textarea").first();
  await expect(composer).toBeVisible({ timeout: 30_000 });

  await composer.fill("Create a realistic sports car with detailed bodywork and four wheels");
  await composer.press("Enter");
  await expect(page.locator("body")).toContainText("Prepared vehicle artifact", { timeout: 30_000 });

  const artifactLink = page.locator('a[href^="/app/artifacts/"]').first();
  await expect(artifactLink).toBeVisible({ timeout: 15_000 });
  const href = await artifactLink.getAttribute("href");
  expect(href).toMatch(/^\/app\/artifacts\/[0-9a-f-]{36}$/i);
  await page.screenshot({ path: join(outDir, "workspace-initial.png") });

  // Open persisted artifact viewer & reload
  await page.goto(href!);
  await expect(page.getByRole("heading", { name: /realistic sports car/i }).first()).toBeVisible({
    timeout: 15_000,
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: /realistic sports car/i }).first()).toBeVisible({
    timeout: 15_000,
  });
  await page.screenshot({ path: join(outDir, "workspace-reopened.png") });
});
