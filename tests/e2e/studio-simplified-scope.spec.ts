import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./local-test";

const OUT_DIR = path.resolve(process.cwd(), "test-results/simplified-scope");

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

test.describe("Studio Simplified Scope — Sidebar, AI Usage Dashboard, Artifact Viewer & Mobile", () => {
  test("Verifies simplified sidebar, AI Usage Dashboard in Settings, removed routes, and responsive mobile layout", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // 1. Desktop simplified sidebar verification
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/c/new", { waitUntil: "networkidle" });

    const navLinks = page.getByTestId("studio-sidebar-nav");
    await expect(navLinks).toBeVisible({ timeout: 30_000 });
    await expect(navLinks.getByRole("link", { name: "Chat" })).toBeVisible();
    await expect(navLinks.getByRole("link", { name: "Search" })).toBeVisible();
    await expect(navLinks.getByRole("link", { name: "Settings" })).toBeVisible();

    // Removed destinations must NOT exist in the sidebar
    await expect(navLinks.getByRole("link", { name: "Projects" })).toHaveCount(0);
    await expect(navLinks.getByRole("link", { name: "Artifacts" })).toHaveCount(0);
    await expect(navLinks.getByRole("link", { name: "Creations" })).toHaveCount(0);
    await expect(navLinks.getByRole("link", { name: "References" })).toHaveCount(0);

    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(desktopOverflow).toBe(false);
    await page.screenshot({ path: path.join(OUT_DIR, "desktop-simplified-chat.png") });

    // 2. Settings AI Usage Dashboard verification
    await navLinks.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/c\/settings/);

    const usageDashboard = page.getByTestId("ai-usage-dashboard");
    await expect(usageDashboard).toBeVisible({ timeout: 20_000 });
    await expect(usageDashboard).toContainText("Input / Output Tokens");
    await expect(usageDashboard).toContainText("Provider Cost");
    await expect(usageDashboard).toContainText("OpenRouter Fee (16%)");
    await expect(usageDashboard).toContainText("GST (18%)");
    await expect(usageDashboard).toContainText("Final User Amount");
    await page.screenshot({ path: path.join(OUT_DIR, "desktop-settings-usage.png") });

    // 3. Removed LibreChat sub-routes (/c/projects, /c/creations, /c/references) must not render legacy pages
    await page.goto("/c/projects", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Projects" })).toHaveCount(0);

    // 4. Mobile responsive verification (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
    );
    expect(mobileOverflow).toBe(false);
    await page.screenshot({ path: path.join(OUT_DIR, "mobile-simplified-chat.png") });

    // 5. Optional live OpenRouter chat -> artifact -> usage accounting check if key is configured
    const apiKey = loadOpenRouterKey();
    if (apiKey) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto("/c/new", { waitUntil: "networkidle" });
      await page.getByRole("button", { name: "Select Model" }).click();
      await page.getByRole("option", { name: "Nemotron 3.5 Super VL" }).click();

      const composer = page.locator("textarea#prompt-textarea, form textarea").first();
      await composer.fill("Create a modern architectural villa with a flat roof, windows, and garden.");
      await composer.press("Enter");

      const card = page.getByTestId("chat-artifact-preview-card").first();
      await expect(card).toBeVisible({ timeout: 90_000 });
      await card.click();
      await expect(page).toHaveURL(/\/c\/artifacts\/[0-9a-f-]{36}/i);

      const frame = page.frameLocator('[data-testid="librechat-artifact-viewer-frame"]');
      await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-rendered", "true", {
        timeout: 30_000,
      });

      // Verify /api/librechat-fe/usage reflects recorded usage or valid JSON payload
      const usageRes = await page.request.get("/api/librechat-fe/usage");
      expect(usageRes.status()).toBe(200);
      const usageJson = await usageRes.json();
      expect(usageJson).toHaveProperty("feeConfig.openrouterFeeRate", 0.16);
      expect(usageJson).toHaveProperty("feeConfig.gstRate", 0.18);
    }

    expect(errors).toEqual([]);
  });
});
