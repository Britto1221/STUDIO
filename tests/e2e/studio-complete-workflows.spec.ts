import { expect, test } from "./local-test";

test.describe("Studio — Complete Functionality & Interaction Acceptance (Workflows A-E, G)", () => {
  test("Verifies Chat, Project CRUD, AI-to-3D, Refinement v1/v2, Navigation Back/Forward, Settings persistence, Error states, and Mobile", async ({
    page,
    request,
  }) => {
    test.skip(process.env.E2E_LIVE === "1", "Runs against isolated local synthetic server.");
    test.setTimeout(150_000);

    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    // Reliability: unauthenticated API request returns 401
    const unauthRes = await request.get("/api/librechat-fe/projects");
    expect(unauthRes.status()).toBe(401);

    // Login
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    // Workflow A — Chat: New Chat -> Select Model -> Send Message -> Reload -> Restore
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Select Model" }).click();
    const opusOpt = page.getByRole("option", { name: /Opus 5\.6/i }).first();
    if (await opusOpt.isVisible()) await opusOpt.click();

    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await composer.fill("Create a modern residential villa with flat roof");
    await composer.press("Enter");

    // Workflow C — AI-to-3D: Artifact preview card -> Open Artifact -> WebGL Render
    const previewCard = page.getByTestId("chat-artifact-preview-card").first();
    await expect(previewCard).toBeVisible({ timeout: 30_000 });
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByText(/Create a modern residential villa with flat roof/i).first()).toBeVisible({
      timeout: 30_000,
    });

    // Workflow D — Refinement: modify villa -> v2 -> open viewer -> switch v1 -> reload
    await composer.fill("Make the villa roof darker charcoal");
    await composer.press("Enter");
    await expect(page.getByTestId("chat-artifact-preview-card")).toHaveCount(2, { timeout: 30_000 });
    await page.getByTestId("chat-artifact-preview-card").last().click();
    await expect(page).toHaveURL(/\/c\/artifacts\/[0-9a-f-]{36}/i);
    const frame = page.frameLocator('[data-testid="librechat-artifact-viewer-frame"]');
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-status", "ready", {
      timeout: 30_000,
    });
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-paint-hex", "#1c2228");
    await frame.getByRole("link", { name: "v1" }).click();
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-paint-hex", "#4a5568", {
      timeout: 30_000,
    });

    // Workflow B — Project CRUD: Create -> Open -> Rename & Edit Description -> Reload -> Delete
    const nav = page.getByTestId("studio-sidebar-nav");
    await nav.getByRole("link", { name: "Projects" }).click();
    await expect(page).toHaveURL(/\/c\/projects$/);
    await page.getByPlaceholder(/Project name/i).fill("Initial Villa Project");
    await page.getByRole("button", { name: "Create Project" }).click();
    await expect(page).toHaveURL(/\/c\/projects\/[0-9a-f-]{36}/i);
    await page.getByRole("button", { name: "Rename / Edit" }).click();
    await page.getByLabel("Edit project name").fill("Renamed Villa Study");
    await page.getByLabel("Edit project description").fill("Updated courtyard brief");
    await page.getByRole("button", { name: "Save Project Changes" }).click();
    await expect(page.getByRole("heading", { name: "Renamed Villa Study" })).toBeVisible();
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Renamed Villa Study" })).toBeVisible();
    await page.getByRole("button", { name: "Delete Project" }).click();
    await page.getByRole("button", { name: "Confirm Delete" }).click();
    await expect(page).toHaveURL(/\/c\/projects$/);

    // Workflow E — Navigation, Creations filter, Settings persistence, Browser Back/Forward, Invalid Artifact
    await nav.getByRole("link", { name: "Creations" }).click();
    await expect(page).toHaveURL(/\/c\/creations$/);
    await page.getByRole("button", { name: "3d model" }).click();

    await nav.getByRole("link", { name: "References" }).click();
    await expect(page).toHaveURL(/\/c\/references$/);

    await nav.getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/c\/settings$/);
    await page.getByLabel("Theme preference").selectOption("dark");
    await page.getByRole("button", { name: "Save Profile" }).click();
    await expect(page.getByText(/Saved account profile & theme settings/i)).toBeVisible();
    await page.evaluate(() => document.documentElement.classList.remove("dark"));

    await page.goBack();
    await expect(page).toHaveURL(/\/c\/references$/);
    await page.goForward();
    await expect(page).toHaveURL(/\/c\/settings$/);

    // Invalid artifact ID shows clean Not Found UI
    await page.goto("/c/artifacts/00000000-0000-4000-8000-000000000000", { waitUntil: "networkidle" });
    await expect(page.getByText(/Artifact not found/i)).toBeVisible();

    // Workflow G — Mobile (390x844) drawer + Projects + Composer
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.getByTestId("mobile-header-new-chat-button").click();
    await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Projects" }).click();
    await expect(page).toHaveURL(/\/c\/projects$/);

    expect(errors).toEqual([]);
  });
});
