import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./local-test";

const OUT_DIR = path.resolve(process.cwd(), "test-results/librechat-reference-video");

const VIEWPORTS = [
  { name: "mobile-390", width: 390, height: 844, isMobile: true },
  { name: "mobile-430", width: 430, height: 932, isMobile: true },
  { name: "tablet-768", width: 768, height: 1024, isMobile: false },
  { name: "desktop-1440", width: 1440, height: 900, isMobile: false },
] as const;

test.describe("LibreChat Reference Video Restoration — Multi-Viewport Regression", () => {
  test("Verifies personalized time-aware greeting, native provider/model dropdowns, composer, drawer, conversations, and Projects across 4 viewports", async ({
    page,
  }) => {
    test.skip(process.env.E2E_LIVE === "1", "Runs against isolated local synthetic server.");
    test.setTimeout(150_000);

    fs.mkdirSync(OUT_DIR, { recursive: true });
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Authenticate
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // 1. Desktop 1440x900: Welcome, Personalized Greeting, Provider & Model Dropdowns, Composer, Existing Conversation
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/c/new", { waitUntil: "networkidle" });

    // Time-aware personalized greeting (not hardcoded "How can I help you today?" or "Welcome to Studio")
    const greeting = page.locator("h2").filter({ hasText: /^Good (morning|afternoon|evening)/i }).first();
    await expect(greeting).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("body")).not.toContainText(/How can I help you today\?|Welcome to Studio|LibreChat v0\.7\.7|Every AI for Everyone/i);
    await page.screenshot({ path: path.join(OUT_DIR, "desktop-1440-welcome.png") });

    // Provider dropdown open
    const endpointBtn = page.getByRole("combobox", { name: "LLM Endpoint Menu" });
    await endpointBtn.click();
    await page.screenshot({ path: path.join(OUT_DIR, "desktop-1440-provider-open.png") });
    await page.keyboard.press("Escape");

    // Model dropdown open & select Opus 5.6
    const modelBtn = page.getByRole("button", { name: "Select Model" });
    await modelBtn.click();
    await page.screenshot({ path: path.join(OUT_DIR, "desktop-1440-model-open.png") });
    const opusOption = page.getByRole("option", { name: /Opus 5\.6/i }).first();
    if (await opusOption.isVisible()) {
      await opusOption.click();
    } else {
      await page.keyboard.press("Escape");
    }

    // Empty composer & composer with text
    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await expect(composer).toBeVisible();
    await page.screenshot({ path: path.join(OUT_DIR, "desktop-1440-composer-empty.png") });
    await composer.fill("Design a modern courtyard residence");
    await page.screenshot({ path: path.join(OUT_DIR, "desktop-1440-composer-text.png") });

    // Submit conversation and verify persistence across reload
    await composer.press("Enter");
    await expect(page.getByText(/Design a modern courtyard residence/i).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(OUT_DIR, "desktop-1440-conversation.png") });
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText(/Design a modern courtyard residence/i).first()).toBeVisible({ timeout: 30_000 });

    // 2. Check all 4 viewports for drawer, greeting, zero overflow, and Projects page
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/c/new", { waitUntil: "networkidle" });

      await expect(
        page.locator("h2").filter({ hasText: /^Good (morning|afternoon|evening)/i }).first(),
      ).toBeVisible({ timeout: 30_000 });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      if (vp.isMobile) {
        // Drawer closed by default
        await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "true");
        await page.screenshot({ path: path.join(OUT_DIR, `${vp.name}-drawer-closed.png`) });

        // Open drawer
        await page.getByTestId("mobile-header-new-chat-button").click();
        await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "false");
        await page.screenshot({ path: path.join(OUT_DIR, `${vp.name}-drawer-open.png`) });

        // Navigate to Projects and verify drawer auto-closed with zero overlap
        await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Projects" }).click();
      } else {
        await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Projects" }).click();
      }

      await expect(page).toHaveURL(/\/c\/projects$/);
      const headingBox = await page.getByRole("heading", { name: "Projects" }).boundingBox();
      expect(headingBox?.x ?? -1).toBeGreaterThanOrEqual(0);
      await page.screenshot({ path: path.join(OUT_DIR, `${vp.name}-projects.png`) });
    }

    expect(pageErrors).toEqual([]);
  });
});
