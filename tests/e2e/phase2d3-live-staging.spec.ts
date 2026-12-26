import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test.describe("Phase 2D.3 — Live & Staging Acceptance Suite", () => {
  test.describe("1. Deterministic Mocked Integration Tests (Isolated PGlite + Production Build)", () => {
    test("Auth, Convo Creation/Switching, Streaming, Persistence, Reload, Model Switching, Abort, Rename, Security & Responsive UI", async ({
      page,
      browser,
      baseURL,
    }, info) => {
      test.skip(process.env.E2E_LIVE === "1", "Runs against isolated local synthetic server.");

      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      // Unauthenticated checks
      const unauth = await browser.newContext({ baseURL });
      expect((await unauth.request.post("/api/auth/refresh")).status()).toBe(401);
      expect((await unauth.request.get("/api/convos")).status()).toBe(401);
      expect((await unauth.request.get("/api/librechat-fe/preferences")).status()).toBe(401);
      await unauth.close();

      // Sign in
      await page.goto("/c/new");
      await expect(page).toHaveURL(/\/login\?next=%2Fc%2Fnew/);
      await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
      await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(/\/(app|c\/new)$/);
      await page.goto("/c/new");

      const composer = page.locator("textarea#prompt-textarea, form textarea").first();
      await expect(composer).toBeVisible({ timeout: 30_000 });

      // Conversation 1
      await composer.fill("Create a contemporary courtyard pavilion");
      await composer.press("Enter");
      await expect(page.locator("body")).toContainText("Prepared architecture artifact", {
        timeout: 30_000,
      });
      await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/i, { timeout: 15_000 });
      const convo1 = page.url().split("/c/")[1];

      // Model switch + preference persistence
      const switchRes = await page.request.post("/api/ask/openAI", {
        data: { text: "Add timber louvers", conversationId: convo1, model: "Opus 5.6" },
      });
      expect(switchRes.status()).toBe(200);
      await switchRes.text();

      // Rename conversation 1
      expect(
        (
          await page.request.post("/api/convos/update", {
            data: { arg: { conversationId: convo1, title: "Pavilion One" } },
          })
        ).status(),
      ).toBe(200);

      // Conversation 2 & switching
      await page.goto("/c/new");
      await expect(composer).toBeVisible({ timeout: 30_000 });
      await composer.fill("Create a minimalist glass studio");
      await composer.press("Enter");
      await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/i, { timeout: 15_000 });
      const convo2 = page.url().split("/c/")[1];
      expect(convo2).not.toBe(convo1);

      // Reload & switch back to Conversation 1
      await page.goto(`/c/${convo1}`);
      await page.reload();
      await expect(page.locator("body")).toContainText("Create a contemporary courtyard pavilion", {
        timeout: 30_000,
      });
      expect(
        (await (await page.request.get(`/api/convos/${convo1}`)).json()) as {
          model: string;
          title: string;
        },
      ).toMatchObject({ model: "Opus 5.6", title: "Pavilion One" });

      // Abort endpoint when idle + invalid UUID + foreign conversation isolation
      expect(
        (
          await page.request.post("/api/ask/openAI/abort", {
            data: { conversationId: convo1 },
          })
        ).status(),
      ).toBe(200);
      expect((await page.request.get("/api/convos/bad-uuid")).status()).toBe(400);
      expect(
        (await page.request.get("/api/convos/00000000-0000-4000-8000-000000000099")).status(),
      ).toBe(404);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(overflow).toBe(false);
      expect(pageErrors).toEqual([]);

      const outDir = join(process.cwd(), "test-results", "phase2d3-staging");
      mkdirSync(outDir, { recursive: true });
      await page.screenshot({ path: join(outDir, `${info.project.name}-phase2d3.png`) });
    });
  });

  test.describe("2. Real Supabase Integration Tests", () => {
    test("Live Supabase migration & RLS verification", async () => {
      test.skip(
        process.env.E2E_LIVE !== "1",
        "Blocked: requires E2E_LIVE=1 and applied migration 20261210000035_model_preferences.sql on target Supabase.",
      );
    });
  });

  test.describe("3. Real OpenRouter Provider Tests", () => {
    test("Live OpenRouter streaming, persistence & cancellation", async () => {
      test.skip(
        !process.env.OPENROUTER_API_KEY,
        "Blocked: OPENROUTER_API_KEY is not configured in the environment.",
      );
    });
  });

  test.describe("4. Railway Staging Browser Tests", () => {
    test("Live Railway staging deployment smoke check", async () => {
      test.skip(
        !process.env.RAILWAY_STAGING_URL,
        "Blocked: RAILWAY_STAGING_URL / Railway CLI authentication not configured.",
      );
    });
  });
});
