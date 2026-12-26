import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test.describe("Phase 2K — Persisted Artifact Viewer & 3D Rendering Integration", () => {
  test("Renders persisted v1 & v2 villa geometry via UnifiedWebGLRenderer, verifies controls, Details & reload", async ({
    page,
  }) => {
    test.skip(process.env.E2E_LIVE === "1", "Runs against isolated local synthetic server.");

    const outDir = join(process.cwd(), "test-results", "phase2k");
    mkdirSync(outDir, { recursive: true });

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Create villa v1 in /c/new
    await page.goto("/c/new");
    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await expect(composer).toBeVisible({ timeout: 30_000 });
    await composer.fill(
      "Create a contemporary two-storey villa with a flat roof and large glazing",
    );
    await composer.press("Enter");
    await expect(page.locator('a[href^="/app/artifacts/"]')).toHaveCount(1, { timeout: 30_000 });

    // Refine villa -> v2 (darker roof)
    await composer.fill(
      "Make the roof darker and improve exterior materials while preserving geometry",
    );
    await composer.press("Enter");
    await expect(page.locator('a[href^="/app/artifacts/"]')).toHaveCount(2, { timeout: 30_000 });

    const v2Href = await page.locator('a[href^="/app/artifacts/"]').last().getAttribute("href");
    expect(v2Href).toMatch(/^\/app\/artifacts\/[0-9a-f-]{36}$/i);

    // Open v2 in Artifact Viewer
    await page.goto(v2Href!);
    const viewport = page.getByTestId("artifact-3d-viewport");
    await expect(viewport).toHaveAttribute("data-status", "ready", { timeout: 20_000 });
    await expect(viewport).toHaveAttribute("data-paint-hex", "#1c2228");
    const canvas = page.getByTestId("artifact-3d-canvas");
    await expect(canvas).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Loaded 3d_model artifact payload");

    // Verify canvas renders non-empty WebGL pixels
    const hasPixels = await page.evaluate(() => {
      const c = document.querySelector('[data-testid="artifact-3d-canvas"]') as HTMLCanvasElement | null;
      return Boolean(c && c.width >= 320 && c.height >= 260 && c.toDataURL("image/png").length > 1000);
    });
    expect(hasPixels).toBe(true);
    await page.screenshot({ path: join(outDir, "villa-v2-rendered.png") });

    // Verify Orbit drag, Zoom In, Fit Model, Reset Camera
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.mouse.move(box!.x + box!.width / 2 + 80, box!.y + box!.height / 2 - 30);
    await page.mouse.up();
    await page.getByRole("button", { name: "Zoom In" }).click();
    await expect(viewport).toHaveAttribute("data-camera-state", /^zoom:/);
    await page.getByRole("button", { name: "Fit Model" }).click();
    await expect(viewport).toHaveAttribute("data-camera-state", /^fit:/);
    await page.screenshot({ path: join(outDir, "viewer-controls.png") });
    await page.getByRole("button", { name: "Reset Camera" }).click();
    await expect(viewport).toHaveAttribute("data-camera-state", "reset");

    // Check Details tab displays actual persisted metadata
    await page.getByRole("button", { name: "Details" }).click();
    await expect(page.locator("body")).toContainText("residential-architecture");
    await expect(page.locator("body")).toContainText("#1c2228");
    await page.getByRole("button", { name: "3D" }).click();

    // Switch from v2 to v1 -> verify original geometry/finish & reload persistence
    await page.getByRole("link", { name: /^v1$/i }).click();
    await expect(viewport).toHaveAttribute("data-status", "ready", { timeout: 20_000 });
    await expect(viewport).toHaveAttribute("data-paint-hex", "#4a5568");
    await page.screenshot({ path: join(outDir, "villa-v1-rendered.png") });

    await page.reload();
    await expect(viewport).toHaveAttribute("data-status", "ready", { timeout: 20_000 });
    await expect(viewport).toHaveAttribute("data-paint-hex", "#4a5568");

    expect(pageErrors).toEqual([]);
  });
});
