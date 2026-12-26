import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test.describe("Phase 2G — AI-to-3D End-to-End Validation & Artifact Revisions", () => {
  test("Scenarios 1–4: Architectural Villa, Sports Car, Refinement Revisions & Artifact Reopening", async ({
    page,
  }) => {
    test.skip(process.env.E2E_LIVE === "1", "Uses isolated local synthetic server.");

    const outDir = join(process.cwd(), "test-results", "phase2g-ai-to-3d");
    mkdirSync(outDir, { recursive: true });

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Scenario 1: Architectural Villa
    await page.goto("/c/new");
    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await expect(composer).toBeVisible({ timeout: 30_000 });

    const villaPrompt =
      "Create a contemporary two-storey residential villa with a flat roof, floor-to-ceiling windows, a landscaped entrance, and a covered parking area.";
    await composer.fill(villaPrompt);
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("Prepared architecture artifact", {
      timeout: 30_000,
    });

    const villaLink = page.locator('a[href^="/app/artifacts/"]').last();
    await expect(villaLink).toBeVisible({ timeout: 15_000 });
    const villaHref = await villaLink.getAttribute("href");
    expect(villaHref).toMatch(/^\/app\/artifacts\/[0-9a-f-]{36}$/i);

    // Scenario 3: Follow-up Refinement in the same conversation -> Revision 2
    const refinePrompt =
      "Make the roof darker, improve the exterior materials, and add more realistic lighting without changing the overall geometry.";
    await composer.fill(refinePrompt);
    await composer.press("Enter");
    await expect(page.locator('a[href^="/app/artifacts/"]')).toHaveCount(2, { timeout: 30_000 });
    const v2Href = await page.locator('a[href^="/app/artifacts/"]').last().getAttribute("href");
    expect(v2Href).toMatch(/^\/app\/artifacts\/[0-9a-f-]{36}$/i);
    expect(v2Href).not.toBe(villaHref);

    // Open v2 artifact viewer -> verify title, reload, and screenshot
    await page.goto(v2Href!);
    await expect(page.getByRole("heading", { name: /contemporary two-storey/i }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.reload();
    await expect(page.getByRole("heading", { name: /contemporary two-storey/i }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page.screenshot({ path: join(outDir, "villa-artifact-reopened.png") });

    // Scenario 2: Sports Car in a new conversation
    await page.goto("/c/new");
    await expect(composer).toBeVisible({ timeout: 30_000 });
    await composer.fill(
      "Create a realistic sports car with detailed bodywork, four wheels, windows, headlights, and a studio lighting environment.",
    );
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("Prepared vehicle artifact", {
      timeout: 30_000,
    });
    const carHref = await page.locator('a[href^="/app/artifacts/"]').last().getAttribute("href");
    expect(carHref).toMatch(/^\/app\/artifacts\/[0-9a-f-]{36}$/i);

    // Verify Artifacts library lists both logical artifacts
    await page.goto("/app/artifacts");
    await expect(page.locator("body")).toContainText(/contemporary two-storey/i, {
      timeout: 15_000,
    });
    await expect(page.locator("body")).toContainText(/realistic sports car/i, { timeout: 15_000 });
    await page.screenshot({ path: join(outDir, "artifacts-library-populated.png") });

    // Missing / invalid artifact ID renders Not Found cleanly
    const badArtifactRes = await page.goto("/app/artifacts/not-a-uuid");
    const bodyText = (await page.locator("body").textContent()) ?? "";
    expect(badArtifactRes?.status() === 404 || /404|not found/i.test(bodyText)).toBe(true);

    expect(pageErrors).toEqual([]);
  });
});
