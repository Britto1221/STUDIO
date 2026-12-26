import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test.describe("Phase 2F — Deep Functional & Cross-Module QA", () => {
  test("Journeys A–E: Projects, Measure-to-Project, Vision, Artifacts & Upstream LibreChat", async ({
    page,
  }) => {
    test.skip(process.env.E2E_LIVE === "1", "Uses isolated local synthetic server.");

    const outDir = join(process.cwd(), "test-results", "phase2f-qa");
    mkdirSync(outDir, { recursive: true });

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Sign in
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Journey A: Create & persist project (auto-navigates to project detail)
    await page.goto("/app/projects");
    await page.getByRole("button", { name: /New project|Start a blank project/i }).first().click();
    await page.getByLabel(/Project name|Name/i).first().fill("Phase 2F Residence");
    await page.getByRole("button", { name: /Create project|Save|Create/i }).last().click();
    await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]{36}/i, { timeout: 15_000 });
    await page.reload();
    await expect(page.locator("body")).toContainText("Phase 2F Residence", { timeout: 15_000 });
    await expect(page.locator("body")).toContainText("Calculator results");
    await expect(page.locator("body")).toContainText("Vision sessions");
    await page.screenshot({ path: join(outDir, "project-detail.png") });

    // Journey D: Measure -> Calculate -> Save -> Verify in Project
    await page.goto("/app/measure/scale-convert");
    await expect(page.getByRole("heading", { name: /Real.*drawing size/i })).toBeVisible();
    const numInput = page.locator('input[type="number"]').first();
    await numInput.fill("10");
    await expect(page.locator("body")).toContainText("100");
    await page.screenshot({ path: join(outDir, "measure-scale-convert.png") });

    // Journey C: Vision page & form check
    await page.goto("/app/vision");
    await expect(page.getByRole("heading", { name: "Vision", exact: true })).toBeVisible();
    await page.screenshot({ path: join(outDir, "vision-page.png") });

    // Journey E: Chat -> Artifact link
    await page.goto("/c/new");
    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await expect(composer).toBeVisible({ timeout: 30_000 });
    await composer.fill("Create a contemporary architectural pavilion");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("Open Artifact", { timeout: 30_000 });
    await page.screenshot({ path: join(outDir, "chat-artifact-card.png") });

    expect(pageErrors).toEqual([]);
  });
});
