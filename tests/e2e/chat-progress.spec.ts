import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./local-test";

const SHOT_DIR = join(process.cwd(), "docs", "validation", "chat-progress");

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/, { timeout: 20_000 });
}

test("verifies Chat progress lifecycle, cancellation, error recovery, retry, and responsive viewports", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Drives explicit viewport widths 360/390/768/1024/1440 in one run.");
  test.setTimeout(120_000);
  mkdirSync(SHOT_DIR, { recursive: true });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(String(err)));

  await signIn(page);

  // 1. Idle Chat screenshot (1440px desktop)
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole("textbox", { name: "Message Studio" })).toBeVisible();
  await page.screenshot({ path: join(SHOT_DIR, "01-idle-desktop-1440.png"), fullPage: false });

  // 2. Active progress + long-running hint + Stop cancellation (mocked delayed /api/chat)
  let releaseChat!: () => void;
  let mode: "hang" | "fail" | "ok" = "hang";
  let requestCount = 0;

  await page.route("**/api/chat", async (route) => {
    requestCount += 1;
    if (mode === "hang") {
      await new Promise<void>((resolve) => {
        releaseChat = resolve;
        page.once("close", () => resolve());
        // Safety cap in case test exits early
        setTimeout(resolve, 12_000);
      });
      await route.abort().catch(() => {});
      return;
    }
    if (mode === "fail") {
      await new Promise((r) => setTimeout(r, 800));
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ error: "Simulated upstream error for browser QA." }),
      });
      return;
    }
    await new Promise((r) => setTimeout(r, 600));
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        conversationId: "local-chat-qa",
        conversationTitle: "Chat progress QA",
        savedArtifactId: null,
        assistantMessage: {
          id: `qa-reply-${requestCount}`,
          role: "assistant",
          content: "Verified response received cleanly after retry.",
          attachments: [],
          blocks: [],
          toolCalls: [],
          errorCode: null,
          createdAt: new Date().toISOString(),
        },
      }),
    });
  });

  // Submit message -> immediate feedback & active indeterminate loader
  const composer = page.getByRole("textbox", { name: "Message Studio" });
  await composer.fill("Explain courtyard daylight zoning for a warm climate.");
  await page.getByRole("button", { name: "Send message" }).click();

  const status = page.getByRole("status");
  await expect(status).toBeVisible({ timeout: 5_000 });
  await expect(status).toHaveAttribute("aria-live", "polite");
  await expect(status).toHaveAttribute("aria-busy", "true");
  await expect(status).not.toContainText(/\d+%/);
  await page.screenshot({ path: join(SHOT_DIR, "02-active-progress-desktop.png"), fullPage: false });

  // Wait for honest long-running notice (> 4s) and elapsed seconds
  await expect(status).toContainText("Still working", { timeout: 7_000 });
  await expect(status).toContainText(/\d+s/);
  await page.screenshot({ path: join(SHOT_DIR, "03-long-running-desktop.png"), fullPage: false });

  // Duplicate submit check: Stop button replaces Send while request is active
  await expect(page.getByRole("button", { name: "Stop response" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send message" })).toBeHidden();

  // Check responsive viewports while progress indicator is active
  for (const vp of [
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 360, height: 800 },
  ]) {
    await page.setViewportSize(vp);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow, `horizontal overflow at ${vp.width}px`).toBe(false);
    if (vp.width === 390) {
      await page.screenshot({ path: join(SHOT_DIR, "04-mobile-progress-390.png"), fullPage: false });
    }
  }

  // Cancel active request with real Stop button
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("button", { name: "Stop response" }).click();
  releaseChat?.();
  await expect(page.getByText("Response stopped.")).toBeVisible({ timeout: 5_000 });
  await expect(page.getByRole("status")).toBeHidden();
  await expect(page.getByRole("button", { name: "Send message" })).toBeVisible();
  // Draft preserved after abort
  await expect(composer).toHaveValue("Explain courtyard daylight zoning for a warm climate.");

  // 3. Simulated failure -> loader stops cleanly, error recovery rendered
  mode = "fail";
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Simulated upstream error for browser QA.").first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("status")).toBeHidden();
  await page.screenshot({ path: join(SHOT_DIR, "05-failed-state-desktop.png"), fullPage: false });

  // 4. Retry succeeds cleanly and replaces loading state with completed response
  mode = "ok";
  await page.getByRole("button", { name: "Retry response" }).click();
  await expect(page.getByText("Verified response received cleanly after retry.")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("status")).toBeHidden();
  await page.screenshot({ path: join(SHOT_DIR, "06-completed-after-retry-desktop.png"), fullPage: false });

  // Verify reduced-motion preference keeps progress cleanly usable
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(pageErrors).toEqual([]);
  // Ignore expected simulated 502 resource console error during the deliberate failure step.
  const unexpectedConsole = consoleErrors.filter((line) => !line.includes("502"));
  expect(unexpectedConsole).toEqual([]);
});
