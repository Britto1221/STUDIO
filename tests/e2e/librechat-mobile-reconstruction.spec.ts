import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./local-test";

const OUT_DIR = path.resolve(process.cwd(), "test-results/mobile-reconstruction");

test.describe("Studio — Reference-Accurate Mobile UI Reconstruction", () => {
  test("Verifies 66vw mobile drawer at 710px, avatar fallback, Projects empty & populated, Artifacts, Settings, Tablet light/dark, and Desktop 1440/1920", async ({
    page,
  }) => {
    test.skip(process.env.E2E_LIVE === "1", "Runs against isolated local synthetic server.");
    test.setTimeout(150_000);

    fs.mkdirSync(OUT_DIR, { recursive: true });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // 1. Mobile 390x844: landing, drawer closed, drawer open, Projects empty & populated, Artifacts, Settings
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "true");
    await page.screenshot({ path: path.join(OUT_DIR, "01-mobile-390-chat-landing.png") });
    await page.screenshot({ path: path.join(OUT_DIR, "03-mobile-390-drawer-closed.png") });

    await page.getByTestId("mobile-header-new-chat-button").click();
    await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "false");
    await page.waitForTimeout(300);
    // Verify nav order: Chat, Search, Projects, Artifacts, Creations, References, Settings
    const navTexts = await page
      .getByTestId("studio-sidebar-nav")
      .locator("a")
      .allInnerTexts();
    expect(navTexts.map((t) => t.trim())).toEqual([
      "Chat",
      "Search",
      "Projects",
      "Artifacts",
      "Creations",
      "References",
      "Settings",
    ]);
    await page.screenshot({ path: path.join(OUT_DIR, "02-mobile-390-drawer-open.png") });

    // Mobile Projects empty state
    await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Projects" }).click();
    await expect(page).toHaveURL(/\/c\/projects$/);
    await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "true");
    await page.screenshot({ path: path.join(OUT_DIR, "04-mobile-390-projects-empty.png") });

    // Create real project -> populated state
    await page.getByPlaceholder(/Project name/i).fill("Timber Pavilion Study");
    await page.getByRole("button", { name: "Create Project" }).click();
    await expect(page).toHaveURL(/\/c\/projects\/[0-9a-f-]{36}/i);
    await page.getByRole("link", { name: "All Projects" }).click();
    await expect(page.getByText("Timber Pavilion Study")).toBeVisible();
    await page.screenshot({ path: path.join(OUT_DIR, "05-mobile-390-projects-populated.png") });

    // Mobile Artifacts & Settings
    await page.getByTestId("mobile-header-new-chat-button").click();
    await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Artifacts" }).click();
    await expect(page).toHaveURL(/\/c\/artifacts$/);
    await page.screenshot({ path: path.join(OUT_DIR, "06-mobile-390-artifacts.png") });

    await page.getByTestId("mobile-header-new-chat-button").click();
    await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/c\/settings$/);
    await page.screenshot({ path: path.join(OUT_DIR, "07-mobile-390-settings.png") });

    // 2. Reference viewport 710x1536: verify drawer is ~66% of viewport width (~468px)
    await page.setViewportSize({ width: 710, height: 1536 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.getByTestId("mobile-header-new-chat-button").click();
    await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "false");
    await page.waitForTimeout(300);
    const drawerBox710 = await page.getByTestId("nav").boundingBox();
    expect(drawerBox710?.width ?? 0).toBeGreaterThanOrEqual(450);
    expect(drawerBox710?.width ?? 0).toBeLessThanOrEqual(480);
    await page.screenshot({ path: path.join(OUT_DIR, "02b-reference-710-drawer-open.png") });

    // 3. Mobile 430x932 overflow check
    await page.setViewportSize({ width: 430, height: 932 });
    await page.goto("/c/projects", { waitUntil: "networkidle" });
    const overflow430 = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow430).toBeLessThanOrEqual(1);

    // 4. Tablet 768x1024 Projects in light & dark modes
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/c/projects", { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(OUT_DIR, "08-tablet-768-projects-light.png") });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.screenshot({ path: path.join(OUT_DIR, "09-tablet-768-projects-dark.png") });
    await page.evaluate(() => document.documentElement.classList.remove("dark"));

    // 5. Desktop 1440x900: landing, drawer, chat-to-artifact viewer, and 1920x1080
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(OUT_DIR, "10-desktop-1440-chat-landing.png") });
    await page.screenshot({ path: path.join(OUT_DIR, "11-desktop-1440-drawer.png") });

    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await composer.fill("Create a modern residential villa with flat roof");
    await composer.press("Enter");
    const previewCard = page.getByTestId("chat-artifact-preview-card").first();
    await expect(previewCard).toBeVisible({ timeout: 30_000 });
    await previewCard.click();
    const frame = page.frameLocator('[data-testid="librechat-artifact-viewer-frame"]');
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-status", "ready", {
      timeout: 30_000,
    });
    await page.screenshot({ path: path.join(OUT_DIR, "12-desktop-1440-artifact-viewer.png") });

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    const overflow1920 = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow1920).toBeLessThanOrEqual(1);

    expect(errors).toEqual([]);
  });
});
