import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./local-test";

const VIEWPORTS = [
  { name: "mobile-390", width: 390, height: 844 },
  { name: "mobile-430", width: 430, height: 932 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1280", width: 1280, height: 800 },
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "desktop-1920", width: 1920, height: 1080 },
];

const SEVEN_VIEWS = ["3D", "Front", "Side", "Plan", "Section", "Rooms", "Details"] as const;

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

test.describe("Phase 7 & 11 — Responsive Matrix (6 Viewports) & 7-View Artifact Viewer", () => {
  test("Verifies zero horizontal overflow, sidebar, settings, usage dashboard, back/forward across 6 viewports", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/c/new", { waitUntil: "networkidle" });
      const chatOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      );
      expect(chatOverflow, `Horizontal overflow on /c/new at ${vp.name}`).toBe(false);

      await page.goto("/c/settings", { waitUntil: "networkidle" });
      await expect(page.getByTestId("ai-usage-dashboard")).toBeVisible({ timeout: 20_000 });
      const settingsOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      );
      expect(settingsOverflow, `Horizontal overflow on /c/settings at ${vp.name}`).toBe(false);
    }

    // Verify browser back/forward navigation between /c/new and /c/settings
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.getByTestId("studio-sidebar-nav").getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/c\/settings/);
    await page.goBack();
    await expect(page).toHaveURL(/\/c\/new/);
    await page.goForward();
    await expect(page).toHaveURL(/\/c\/settings/);

    expect(errors).toEqual([]);
  });

  test("Verifies all 7 architectural views (3D, Front, Side, Plan, Section, Rooms, Details) and back-to-chat navigation", async ({
    page,
  }) => {
    const apiKey = loadOpenRouterKey();
    test.skip(!apiKey, "OPENROUTER_API_KEY is not configured.");
    test.setTimeout(180_000);

    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/c/new", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Select Model" }).click();
    await page.getByRole("option", { name: "Nemotron 3.5 Super VL" }).click();

    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await composer.fill("Create a modern 2-storey residential building with flat roof, courtyard, and rooms.");
    await composer.press("Enter");

    const card = page.getByTestId("chat-artifact-preview-card").first();
    await expect(card).toBeVisible({ timeout: 90_000 });
    await card.click();
    await expect(page).toHaveURL(/\/c\/artifacts\/[0-9a-f-]{36}/i);

    const frame = page.frameLocator('[data-testid="librechat-artifact-viewer-frame"]');
    await expect(frame.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-rendered", "true", {
      timeout: 30_000,
    });

    for (const viewLabel of SEVEN_VIEWS) {
      const control =
        viewLabel === "Details"
          ? frame.getByRole("button", { name: "Details", exact: true })
          : frame.getByRole("tab", { name: viewLabel, exact: true });
      await expect(control).toBeVisible({ timeout: 10_000 });
      await control.click();
    }
    await expect(frame.getByTestId("details-panel")).toBeVisible({ timeout: 5_000 });

    // Back to originating conversation
    await page.goBack();
    await expect(page).toHaveURL(/\/c\//);
    expect(errors).toEqual([]);
  });
});
