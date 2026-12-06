import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./local-test";
import { compileConstruction } from "../../src/lib/vision/construction";
import { renderGeometryThumbnailSvg } from "../../src/lib/chat/thumbnail";
import { benchmarks } from "../fixtures/architecture/benchmarks";

const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
const shotDir = process.env.CHAT_SCREENSHOT_DIR;

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email!);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
}

test.describe("Conversational Studio UI & Full-Screen 3D Viewer", () => {
  test("renders chat cards and a mocked model in the full-screen viewer without horizontal overflow", async ({
    page,
    browserName,
  }, testInfo) => {
    void browserName;
    test.setTimeout(120_000);
    test.skip(process.env.E2E_LIVE === "1", "This is a UI test using a hand-authored model fixture, not an independent AI evaluation.");
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!compiled.geometry) throw new Error(compiled.issues.join("; "));
    const geometry = compiled.geometry;
    await page.route("**/api/chat", (route) => {
      const request = route.request().postDataJSON() as { message: string; conversationId?: string };
      if (!request.message.startsWith("Design a single-storey courtyard")) return route.fallback();
      return route.fulfill({ json: {
        conversationId: request.conversationId, conversationTitle: "Model fixture", savedArtifactId: null,
        assistantMessage: { id: "fixture-model", role: "assistant", content: "Fixture model for viewer testing.", attachments: [], toolCalls: [],
          createdAt: new Date().toISOString(), blocks: [{ type: "artifact_3d", id: "fixture-card", title: "Fixture model",
            summary: "Hand-authored model fixture", thumbnailUrl: renderGeometryThumbnailSvg(geometry), provenance: "suggested", geometry,
            stats: { walls: geometry.walls.length, forms: geometry.forms?.length ?? 0, openings: geometry.openings.length, levels: Math.max(1, geometry.levels?.length ?? 0) } }] },
      } });
    });

    await signIn(page);

    // 1. Welcome state & mascot
    await expect(page.getByPlaceholder("Ask me anything...")).toBeVisible();
    const welcomeOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(welcomeOverflow).toBe(false);

    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, `${testInfo.project.name}-welcome.png`) });
    }

    // 2. Calculator GenUI card with inline interactive recalculation
    await page.getByPlaceholder("Ask me anything...").fill("Calculate staircase for floor height 3200 mm and tread 280 mm");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.locator("main").getByText(/Staircase/i).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/19 risers/i).first()).toBeVisible();

    const calcOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(calcOverflow).toBe(false);

    // 3. 3D model synthesis -> static thumbnail card (zero inline WebGL canvas) -> full-screen interactive 3D viewer
    await page.getByPlaceholder("Ask me anything...").fill("Design a single-storey courtyard gallery pavilion with perimeter colonnade");
    await page.getByRole("button", { name: "Send message" }).click();
    const openBtn = page.getByRole("button", { name: /Open .* in interactive 3D viewer/i });
    await expect(openBtn).toBeVisible({ timeout: 25_000 });

    const inlineCanvasCount = await page.locator("article canvas").count();
    expect(inlineCanvasCount).toBe(0);

    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, `${testInfo.project.name}-chat-cards.png`) });
    }

    // Open full-screen 3D viewer
    await openBtn.click();
    const dialog = page.getByRole("dialog", { name: /3D model viewer/i });
    await expect(dialog).toBeVisible({ timeout: 15_000 });

    if (shotDir) {
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(shotDir, `${testInfo.project.name}-3d-viewer.png`) });
    }

    // Verify camera presets & display mode pills work and close cleanly
    await dialog.getByRole("button", { name: "Aerial" }).click();
    await dialog.getByRole("button", { name: "Clay" }).click();
    await dialog.getByRole("button", { name: "Close 3D viewer" }).click();
    await expect(dialog).toBeHidden();
    // Reopening must create a usable viewer after the previous scene and context are released.
    await openBtn.click();
    await expect(dialog.locator("canvas")).toBeVisible();
    await dialog.getByRole("button", { name: "Close 3D viewer" }).click();
    await expect(dialog).toBeHidden();

    // Check dark mode clean rendering & zero page errors
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    if (shotDir) {
      await page.screenshot({ path: path.join(shotDir, `${testInfo.project.name}-dark.png`) });
    }
    expect(pageErrors).toEqual([]);
  });
});
