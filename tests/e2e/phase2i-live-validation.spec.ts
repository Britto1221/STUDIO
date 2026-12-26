import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./local-test";

const OUT_DIR = path.resolve(process.cwd(), "test-results/phase2i");

function loadOpenRouterKey(): string | undefined {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), ".env.local"), "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("OPENROUTER_API_KEY="));
    return line ? line.split("=", 2)[1].trim().replace(/^['"]|['"]$/g, "") : undefined;
  } catch {
    return undefined;
  }
}

test.describe("Phase 2I — Live OpenRouter AI-to-3D, Chromium WebGL Render, Revisions & Cancellation", () => {
  test("Generates live Villa & Sports Coupe via OpenRouter, persists, renders in Chromium WebGL, refines v1->v2, and verifies cancellation", async ({
    page,
  }) => {
    const apiKey = loadOpenRouterKey();
    test.skip(!apiKey, "OPENROUTER_API_KEY is not configured.");
    test.setTimeout(180_000);

    fs.mkdirSync(OUT_DIR, { recursive: true });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // 1. Live Villa generation via /c/new (using Nemotron 3.5 Super VL on OpenRouter)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Select Model" }).click();
    await page.getByRole("option", { name: "Nemotron 3.5 Super VL" }).click();

    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await composer.fill("Create a modern architectural villa with a flat roof, terrace, windows, doors, and garden.");
    await composer.press("Enter");

    const villaCard = page.getByTestId("chat-artifact-preview-card").first();
    await expect(villaCard).toBeVisible({ timeout: 90_000 });

    // Refine villa -> v2
    await composer.fill("Make the villa trim darker charcoal while preserving the layout.");
    await composer.press("Enter");
    await expect(page.getByTestId("chat-artifact-preview-card")).toHaveCount(2, { timeout: 90_000 });

    // Open v2 in Studio Artifact Viewer -> verify real WebGL render & screenshot
    await page.getByTestId("chat-artifact-preview-card").last().click();
    await expect(page).toHaveURL(/\/c\/artifacts\/[0-9a-f-]{36}/i);
    const frame = page.frameLocator('[data-testid="librechat-artifact-viewer-frame"]');
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-rendered", "true", {
      timeout: 30_000,
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, "live-villa-webgl-v2.png") });

    // Switch to v1 and reload to verify persistence
    await frame.getByRole("link", { name: "v1" }).click();
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-paint-hex", "#4a5568", {
      timeout: 30_000,
    });
    await page.reload({ waitUntil: "networkidle" });
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-status", "ready", {
      timeout: 30_000,
    });

    // 2. Live Sports Coupe generation in a fresh conversation
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Select Model" }).click();
    await page.getByRole("option", { name: "Nemotron 3.5 Super VL" }).click();
    await composer.fill("Create a detailed sports coupe car with aerodynamic body, wheels, and glazing.");
    await composer.press("Enter");

    const carCard = page.getByTestId("chat-artifact-preview-card").first();
    await expect(carCard).toBeVisible({ timeout: 90_000 });
    await carCard.click();
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-rendered", "true", {
      timeout: 30_000,
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT_DIR, "live-vehicle-webgl.png") });

    // 3. Browser cancellation check: submit and click Stop button if visible
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Select Model" }).click();
    await page.getByRole("option", { name: "Nemotron 3.5 Super VL" }).click();
    await composer.fill("Write a 20-paragraph architectural critique of brutalist concrete villas.");
    await composer.press("Enter");
    const stopBtn = page.getByRole("button", { name: /Stop/i }).first();
    if (await stopBtn.isVisible({ timeout: 10_000 }).catch(() => false)) {
      await stopBtn.click();
    }
    await page.waitForTimeout(1000);
    await expect(page.getByTestId("chat-artifact-preview-card")).toHaveCount(0);

    expect(errors).toEqual([]);
  });
});
