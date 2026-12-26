import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

function loadOpenRouterKey(): string {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  try {
    const raw = readFileSync(join(process.cwd(), ".env.local"), "utf8");
    const line = raw.split(/\r?\n/).find((l) => l.startsWith("OPENROUTER_API_KEY="));
    return line ? line.split("=", 2)[1].trim().replace(/^['"]|['"]$/g, "") : "";
  } catch {
    return "";
  }
}

test("Phase 2I — Live Browser LibreChat -> OpenRouter -> Artifact Persistence & Revision Reopening", async ({
  page,
}) => {
  test.skip(
    process.env.STUDIO_LIVE_OPENROUTER !== "1",
    "Set STUDIO_LIVE_OPENROUTER=1 to run live OpenRouter browser Chat-to-Artifact test.",
  );
  test.setTimeout(180_000);
  expect(loadOpenRouterKey()).toBeTruthy();

  const outDir = join(process.cwd(), "test-results", "phase2i");
  mkdirSync(outDir, { recursive: true });

  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);

  // Set global preference to Nemotron 3.5 Super VL so /c/new routes to live OpenRouter
  const prefRes = await page.request.post("/api/librechat-fe/preferences", {
    data: { scope: "global", modelName: "Nemotron 3.5 Super VL" },
  });
  expect(prefRes.status()).toBe(200);

  await page.goto("/c/new");
  const composer = page.locator("textarea#prompt-textarea, form textarea").first();
  await expect(composer).toBeVisible({ timeout: 30_000 });

  // Also ensure the UI model selector picks Nemotron 3.5 Super VL if another model is shown
  const modelBtn = page
    .locator('button:has-text("Sonnet 5.6"), button:has-text("Luna 6"), button:has-text("Nemotron 3.5 Super VL")')
    .first();
  await expect(modelBtn).toBeVisible({ timeout: 10_000 });
  if (!(await modelBtn.textContent())?.includes("Nemotron 3.5 Super VL")) {
    await modelBtn.click();
    await page.getByText("Nemotron 3.5 Super VL", { exact: true }).first().click();
  }

  // 1. Live architectural generation through LibreChat UI -> OpenRouter -> Artifact persistence
  await composer.fill(
    "Create a contemporary two-storey villa with a flat roof and large glazing. Keep your reply under 4 sentences.",
  );
  await composer.press("Enter");

  const v1Link = page.locator('a[href^="/app/artifacts/"]').last();
  await expect(v1Link).toBeVisible({ timeout: 90_000 });
  const bodyText1 = (await page.locator("body").textContent()) ?? "";
  expect(bodyText1).not.toContain("Prepared architecture artifact");
  const v1Href = await v1Link.getAttribute("href");
  expect(v1Href).toMatch(/^\/app\/artifacts\/[0-9a-f-]{36}$/i);
  await page.screenshot({ path: join(outDir, "live-chat-v1.png") });

  // 2. Follow-up live refinement in the same conversation -> Revision 2
  await composer.fill(
    "Make the roof darker and improve exterior materials while preserving geometry. Keep your reply under 3 sentences.",
  );
  await composer.press("Enter");
  await expect(page.locator('a[href^="/app/artifacts/"]')).toHaveCount(2, { timeout: 90_000 });
  const v2Href = await page.locator('a[href^="/app/artifacts/"]').last().getAttribute("href");
  expect(v2Href).toMatch(/^\/app\/artifacts\/[0-9a-f-]{36}$/i);
  expect(v2Href).not.toBe(v1Href);

  // 3. Reopen persisted v2 artifact & verify v1/v2 revision controls + reload persistence
  await page.goto(v2Href!);
  await expect(page.getByText(/v2 \(Current\)/i)).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("link", { name: /^v1$/i })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/v2 \(Current\)/i)).toBeVisible({
    timeout: 15_000,
  });
  await page.screenshot({ path: join(outDir, "live-artifact-v2-reopened.png") });
});
