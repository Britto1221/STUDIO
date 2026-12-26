import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./local-test";

const SCREENSHOT_DIR = path.resolve(process.cwd(), "test-results/architectural-presentation");

test.describe("Architectural Presentation Workspace — Multi-View & Mobile/Desktop", () => {
  test("Verifies all 6 views, section clipping, v1/v2 revisions, mobile & desktop layouts, and screenshots", async ({
    page,
  }) => {
    test.skip(process.env.E2E_LIVE === "1", "Runs against isolated local synthetic server.");
    test.setTimeout(90_000);

    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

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
      "Create a modern residential villa with flat roof, terrace, and garden",
    );
    await composer.press("Enter");
    await expect(page.locator('a[href^="/app/artifacts/"]')).toHaveCount(1, { timeout: 30_000 });

    // Refine villa -> v2 (darker trim/roof)
    await composer.fill(
      "Make the villa trim darker charcoal while preserving the architectural layout",
    );
    await composer.press("Enter");
    await expect(page.locator('a[href^="/app/artifacts/"]')).toHaveCount(2, { timeout: 30_000 });

    const hrefs = await page
      .locator('a[href^="/app/artifacts/"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("href") || ""));
    const v1Href = hrefs[0];
    const v2Href = hrefs[1];
    expect(v1Href).toBeTruthy();
    expect(v2Href).toBeTruthy();

    for (const [label, viewport] of [
      ["mobile", { width: 390, height: 844 }],
      ["desktop", { width: 1280, height: 800 }],
    ] as const) {
      await page.setViewportSize(viewport);
      await page.goto(v2Href, { waitUntil: "networkidle" });

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      const vp = page.getByTestId("artifact-3d-viewport");
      await expect(vp).toHaveAttribute("data-status", "ready");
      await expect(vp).toHaveAttribute("data-paint-hex", "#1c2228");

      // 3D view
      await expect(page.getByTestId("active-view-badge")).toHaveText("3D VIEW");
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${label}-3d-v2.png`) });

      // Front elevation
      await page.getByRole("tab", { name: "Front" }).click();
      await expect(page.getByTestId("active-view-badge")).toHaveText("FRONT ELEVATION");
      await expect(page.getByTestId("elevation-dimension-callout")).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${label}-front.png`) });

      // Side elevation
      await page.getByRole("tab", { name: "Side" }).click();
      await expect(page.getByTestId("active-view-badge")).toHaveText("SIDE ELEVATION");
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${label}-side.png`) });

      // Top-down Plan
      await page.getByRole("tab", { name: "Plan" }).click();
      await expect(page.getByTestId("active-view-badge")).toContainText("FLOOR PLAN");
      await expect(page.getByTestId("plan-room-legend")).toBeVisible();
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${label}-plan.png`) });

      // Real Section with clipping plane slider
      await page.getByRole("tab", { name: "Section" }).click();
      await expect(page.getByTestId("active-view-badge")).toHaveText("SECTION A - A'");
      const beforeSection = await page.getByTestId("artifact-3d-canvas").screenshot();
      const slider = page.getByTestId("section-cut-slider");
      await slider.fill("-1.5");
      await slider.dispatchEvent("change");
      await page.waitForTimeout(150);
      const afterSection = await page.getByTestId("artifact-3d-canvas").screenshot();
      expect(Buffer.compare(beforeSection, afterSection)).not.toBe(0);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${label}-section.png`) });

      // Rooms
      await page.getByRole("tab", { name: "Rooms" }).click();
      await expect(page.getByTestId("active-view-badge")).toHaveText("SPATIAL ROOMS");
      await expect(page.getByTestId("rooms-panel")).toContainText("Living Room");
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${label}-rooms.png`) });

      // Details
      await page.getByRole("button", { name: "Details" }).click();
      await expect(page.getByTestId("details-panel")).toContainText("Conceptual");
      await expect(page.getByTestId("details-panel")).toContainText("100%");
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `${label}-details.png`) });
    }

    // Verify v1 revision preserves its own paintHex (#4a5568) and works across views
    await page.getByRole("link", { name: "v1" }).click();
    await page.waitForURL(new RegExp(v1Href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    await page.getByRole("tab", { name: "3D" }).click();
    await expect(page.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-paint-hex", "#4a5568");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "desktop-3d-v1.png") });

    // Reload persistence check
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-status", "ready");
    await expect(page.getByTestId("artifact-3d-viewport")).toHaveAttribute("data-paint-hex", "#4a5568");

    expect(errors).toEqual([]);
  });
});
