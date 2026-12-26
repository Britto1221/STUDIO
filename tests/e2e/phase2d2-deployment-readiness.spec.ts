import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test.describe("Phase 2D.2 — Deployment Readiness, Durable Preferences & Security", () => {
  test("Durable PostgreSQL preferences (global > workspace > conversation), reload, security & responsive UI", async ({
    page,
    browser,
    baseURL,
    context,
  }, info) => {
    test.skip(process.env.E2E_LIVE === "1", "Uses isolated local database.");

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Unauthenticated requests rejected
    const unauth = await browser.newContext({ baseURL });
    expect((await unauth.request.get("/api/librechat-fe/preferences")).status()).toBe(401);
    expect(
      (
        await unauth.request.post("/api/librechat-fe/preferences", {
          data: { scope: "global", modelName: "Luna 6" },
        })
      ).status(),
    ).toBe(401);
    await unauth.close();

    // Sign in
    await page.goto("/c/new");
    await expect(page).toHaveURL(/\/login\?next=%2Fc%2Fnew/);
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/(app|c\/new)$/);
    await page.goto("/c/new");
    await expect(page).toHaveURL(/\/c\/new$/);

    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await expect(composer).toBeVisible({ timeout: 30_000 });

    // Set global preference -> Luna 6
    const globalRes = await page.request.post("/api/librechat-fe/preferences", {
      data: { scope: "global", modelName: "Luna 6" },
    });
    expect(globalRes.status()).toBe(200);
    expect((await globalRes.json()) as { modelName: string; source: string }).toMatchObject({
      modelName: "Luna 6",
      source: "global",
    });

    // Reject invalid model and unsupported reasoning effort
    expect(
      (
        await page.request.post("/api/librechat-fe/preferences", {
          data: { scope: "global", modelName: "unknown-model" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await page.request.post("/api/librechat-fe/preferences", {
          data: { scope: "global", modelName: "Haiku 5.6", reasoningEffort: "high" },
        })
      ).status(),
    ).toBe(400);

    // Create conversation via upstream LibreChat composer
    await composer.fill("Create a contemporary courtyard pavilion");
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("Prepared architecture artifact", {
      timeout: 30_000,
    });
    await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/i, { timeout: 15_000 });
    const convoId = page.url().split("/c/")[1];

    // Switch conversation model to Opus 5.6 via /api/ask/openAI
    const askSwitch = await page.request.post("/api/ask/openAI", {
      data: {
        text: "Refine roof overhang",
        conversationId: convoId,
        model: "Opus 5.6",
      },
    });
    expect(askSwitch.status()).toBe(200);
    await askSwitch.text();

    // Verify no legacy studio_lc_model_prefs cookie is used (durable PostgreSQL instead)
    const allCookies = await context.cookies();
    expect(allCookies.some((c) => c.name === "studio_lc_model_prefs")).toBe(false);

    // Reload and verify conversation override persists from PostgreSQL
    await page.reload();
    const prefCheck = (await (
      await page.request.get(`/api/librechat-fe/preferences?conversationId=${convoId}`)
    ).json()) as { modelName: string; source: string };
    expect(prefCheck).toMatchObject({ modelName: "Opus 5.6", source: "conversation" });

    const convoCheck = (await (await page.request.get(`/api/convos/${convoId}`)).json()) as {
      model: string;
    };
    expect(convoCheck.model).toBe("Opus 5.6");

    // Responsive check & screenshot
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(overflow).toBe(false);
    expect(pageErrors).toEqual([]);

    const outDir = join(process.cwd(), "test-results", "phase2d2-deployment");
    mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: join(outDir, `${info.project.name}-phase2d2.png`) });
  });
});
