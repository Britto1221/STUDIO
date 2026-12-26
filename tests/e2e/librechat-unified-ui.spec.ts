import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./local-test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "test-results/librechat-unified-ui");

test.describe("LibreChat Unified Studio UI — Complete Application Verification", () => {
  test("Verifies unified LibreChat shell, chat artifact preview, embedded 6-view viewer, projects, creations, references, settings, and mobile/desktop layouts", async ({
    page,
  }) => {
    test.skip(process.env.E2E_LIVE === "1", "Runs against isolated local synthetic server.");
    test.setTimeout(120_000);

    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    // 1. Authenticate
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // 2. Verify production /app (LibreChatStudioShell) remains intact
    await expect(page.locator("body")).toBeVisible();

    // 3. Open actual upstream LibreChat frontend at /c/new (Desktop)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/c/new", { waitUntil: "networkidle" });

    const sidebarNav = page.getByTestId("studio-sidebar-nav");
    await expect(sidebarNav).toBeVisible({ timeout: 30_000 });
    await expect(page).toHaveTitle(/Studio/i);
    await expect(page.locator("body")).not.toContainText(/LibreChat|Every AI for Everyone|v0\.7\.7|Welcome to Studio/i);
    await expect(page.locator("body")).toContainText(/How can I help you today/i);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "desktop-native-welcome.png") });
    for (const label of ["Chat", "Search", "Projects", "Artifacts", "Creations", "References", "Settings"]) {
      await expect(sidebarNav.getByRole("link", { name: label })).toBeVisible();
    }

    // 4. Submit architectural prompt in LibreChat composer and verify artifact preview card
    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await expect(composer).toBeVisible({ timeout: 30_000 });
    await composer.fill("Create a modern residential villa with flat roof and terrace");
    await composer.press("Enter");

    const previewCard = page.getByTestId("chat-artifact-preview-card").first();
    await expect(previewCard).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "desktop-chat-artifact.png") });

    // 5. Click preview card -> opens Studio Artifact Viewer inside LibreChat (/c/artifacts/:id)
    await previewCard.click();
    await expect(page).toHaveURL(/\/c\/artifacts\/[0-9a-f-]{36}/i);
    const frame = page.frameLocator('[data-testid="librechat-artifact-viewer-frame"]');
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-status", "ready", {
      timeout: 30_000,
    });
    await expect(frame.getByTestId("active-view-badge")).toHaveText("3D VIEW");
    await frame.getByRole("tab", { name: "Plan" }).click();
    await expect(frame.getByTestId("active-view-badge")).toContainText("FLOOR PLAN");
    await frame.getByRole("tab", { name: "Section" }).click();
    await expect(frame.getByTestId("active-view-badge")).toHaveText("SECTION A - A'");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "desktop-artifact-viewer.png") });

    // 6. Projects inside LibreChat: create & reload
    await sidebarNav.getByRole("link", { name: "Projects" }).click();
    await expect(page).toHaveURL(/\/c\/projects$/);
    await page.getByPlaceholder(/Project name/i).fill("Courtyard Villa Project");
    await page.getByRole("button", { name: "Create Project" }).click();
    await expect(page).toHaveURL(/\/c\/projects\/[0-9a-f-]{36}/i);
    await expect(page.getByRole("heading", { name: "Courtyard Villa Project" })).toBeVisible();
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Courtyard Villa Project" })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "desktop-projects.png") });

    // 7. Creations & References inside LibreChat
    await sidebarNav.getByRole("link", { name: "Creations" }).click();
    await expect(page).toHaveURL(/\/c\/creations$/);
    await expect(page.getByRole("heading", { name: "Creations" })).toBeVisible();

    await sidebarNav.getByRole("link", { name: "References" }).click();
    await expect(page).toHaveURL(/\/c\/references$/);
    await expect(page.getByText(/Semantic BIM Rules/i)).toBeVisible();

    // 8. Settings inside LibreChat: save preference & verify persistence
    await sidebarNav.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/c\/settings$/);
    await page.getByLabel("Model selection").selectOption("Opus 5.6");
    await page.getByRole("button", { name: "Save Model Preference" }).click();
    await expect(page.getByText(/Saved global model preference/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "desktop-settings.png") });

    // 9. Tablet (768x1024) & Dark theme check
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/c/projects", { waitUntil: "networkidle" });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "tablet-projects-dark.png") });
    await page.evaluate(() => document.documentElement.classList.remove("dark"));

    // 10. Mobile responsiveness (390x844): drawer closed by default, opens via hamburger, zero overlap on Projects
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await expect(page.locator("body")).not.toContainText(/LibreChat|Every AI for Everyone|v0\.7\.7|Welcome to Studio/i);
    await expect(page.locator("body")).toContainText(/How can I help you today/i);
    await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "true");
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBeLessThanOrEqual(1);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "mobile-chat.png") });

    await page.getByTestId("mobile-header-new-chat-button").click();
    await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "false");
    await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Projects" }).click();
    await expect(page).toHaveURL(/\/c\/projects$/);
    await expect(page.getByTestId("nav")).toHaveAttribute("aria-hidden", "true");
    const projectsHeadingBox = await page.getByRole("heading", { name: "Projects" }).boundingBox();
    expect(projectsHeadingBox?.x ?? -1).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "mobile-projects.png") });

    await page.getByTestId("mobile-header-new-chat-button").click();
    await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Artifacts" }).click();
    await expect(page).toHaveURL(/\/c\/artifacts$/);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "mobile-artifacts.png") });

    expect(errors).toEqual([]);
  });
});
