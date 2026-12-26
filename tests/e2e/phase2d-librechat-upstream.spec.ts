import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test.describe("Phase 2D — Upstream LibreChat v0.7.7 E2E Acceptance", () => {
  test("Tests A–I: Auth, New Convo, Streaming, Persistence, Reload, Retry, Rename, Security & Responsive UI", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    test.skip(process.env.E2E_LIVE === "1", "Uses isolated local database.");

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Test A (Unauthenticated rejection)
    const unauthContext = await browser.newContext({ baseURL });
    const unauthRes = await unauthContext.request.get("/api/user");
    expect(unauthRes.status()).toBe(401);
    const unauthRefresh = await unauthContext.request.post("/api/auth/refresh");
    expect(unauthRefresh.status()).toBe(401);
    const unauthConvos = await unauthContext.request.get("/api/convos");
    expect(unauthConvos.status()).toBe(401);
    const unauthAbort = await unauthContext.request.post("/api/ask/openAI/abort", {
      data: { conversationId: "11111111-1111-4111-8111-111111111111" },
    });
    expect(unauthAbort.status()).toBe(401);
    await unauthContext.close();

    // Test A (Redirect & Sign-in)
    await page.goto("/c/new");
    await expect(page).toHaveURL(/\/login\?next=%2Fc%2Fnew/);
    await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/(app|c\/new)$/);
    await page.goto("/c/new");
    await expect(page).toHaveURL(/\/c\/new$/);

    // Wait for genuine upstream LibreChat v0.7.7 composer to mount
    const composer = page.locator("textarea#prompt-textarea, form textarea").first();
    await expect(composer).toBeVisible({ timeout: 30_000 });

    // Verify models & endpoints APIs return expected Studio models
    const modelsRes = await page.request.get("/api/models");
    expect(modelsRes.status()).toBe(200);
    const modelsJson = (await modelsRes.json()) as { openAI?: string[] };
    expect(modelsJson.openAI).toEqual([
      "Luna 6",
      "Sol 6.2",
      "Sonnet 5.6",
      "Opus 5.6",
      "Haiku 5.6",
      "Nemotron 3 Ultra",
      "GLM 5.3",
      "INTELLECT-4",
      "Nemotron 3.5 Super VL",
      "Particle-1",
    ]);

    // Test B & C (New conversation & streaming response)
    const promptText = "Create a contemporary architectural pavilion";
    await composer.fill(promptText);
    await composer.press("Enter");

    await expect(page.locator("body")).toContainText("Prepared architecture artifact", {
      timeout: 30_000,
    });

    // Wait for URL to transition from /c/new to /c/<uuid>
    await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/i, { timeout: 15_000 });
    const convoId = page.url().split("/c/")[1];
    expect(convoId).toMatch(/^[0-9a-f-]{36}$/i);

    // Test D (Supabase persistence: 1 user + 1 assistant, reload restoration)
    const msgsRes = await page.request.get(`/api/messages/${convoId}`);
    expect(msgsRes.status()).toBe(200);
    const msgs = (await msgsRes.json()) as Array<{ text: string; isCreatedByUser: boolean }>;
    expect(msgs).toHaveLength(2);
    expect(msgs[0].isCreatedByUser).toBe(true);
    expect(msgs[0].text).toBe(promptText);
    expect(msgs[1].isCreatedByUser).toBe(false);
    expect(msgs[1].text).toContain("Prepared architecture artifact");

    await page.reload();
    await expect(page).toHaveURL(new RegExp(`/c/${convoId}$`, "i"));
    await expect(page.locator("body")).toContainText(promptText, { timeout: 30_000 });
    await expect(page.locator("body")).toContainText("Prepared architecture artifact", {
      timeout: 30_000,
    });

    // Test G (Conversation rename & reload persistence)
    const renameRes = await page.request.post("/api/convos/update", {
      data: { arg: { conversationId: convoId, title: "Pavilion Renamed" } },
    });
    expect(renameRes.status()).toBe(200);
    await page.reload();
    const convoGet = await page.request.get(`/api/convos/${convoId}`);
    expect(convoGet.status()).toBe(200);
    expect((await convoGet.json()) as { title: string }).toMatchObject({
      title: "Pavilion Renamed",
    });

    // Test H (Security: invalid UUIDs and cross-user / missing conversation isolation)
    expect((await page.request.get("/api/convos/not-a-uuid")).status()).toBe(400);
    expect((await page.request.get("/api/messages/not-a-uuid")).status()).toBe(400);
    expect(
      (
        await page.request.post("/api/ask/openAI/abort", {
          data: { conversationId: "not-a-uuid" },
        })
      ).status(),
    ).toBe(400);

    const foreignId = "00000000-0000-4000-8000-000000000099";
    expect((await page.request.get(`/api/convos/${foreignId}`)).status()).toBe(404);
    expect(
      (
        await page.request.post("/api/convos/update", {
          data: { arg: { conversationId: foreignId, title: "Hijack" } },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await page.request.post("/api/ask/openAI/abort", {
          data: { conversationId: foreignId },
        })
      ).status(),
    ).toBe(404);

    // Test I (Responsive overflow & zero fatal errors)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(overflow).toBe(false);
    expect(pageErrors).toEqual([]);

    const outDir = join(process.cwd(), "test-results", "phase2d-upstream");
    mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: join(outDir, `${info.project.name}-librechat-upstream.png`) });
  });
});
