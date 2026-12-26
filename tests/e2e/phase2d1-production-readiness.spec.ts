import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test.describe("Phase 2D.1 — Production Readiness & Hardening E2E Acceptance", () => {
  test("Full upstream LibreChat lifecycle, model switching, regeneration, path-traversal & security checks", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    test.skip(process.env.E2E_LIVE === "1", "Uses isolated local database.");

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // 1. Unauthenticated access rejected
    const unauth = await browser.newContext({ baseURL });
    expect((await unauth.request.post("/api/auth/refresh")).status()).toBe(401);
    expect((await unauth.request.get("/api/user")).status()).toBe(401);
    expect((await unauth.request.get("/api/convos")).status()).toBe(401);
    expect((await unauth.request.get("/api/models")).status()).toBe(401);
    expect((await unauth.request.get("/api/endpoints")).status()).toBe(401);
    expect(
      (
        await unauth.request.post("/api/ask/openAI", {
          data: { text: "Hello" },
        })
      ).status(),
    ).toBe(401);
    await unauth.close();

    // 2. Sign in via Studio Supabase login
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

    // 3. Static assets, manifest, SW, and path-traversal protection
    const manifestRes = await page.request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const swRes = await page.request.get("/registerSW.js");
    expect(swRes.status()).toBe(200);
    const traversalRes = await page.request.get("/assets/..%2F..%2Fpackage.json");
    expect([400, 403, 404]).toContain(traversalRes.status());

    // 4. Create conversation & stream response
    const prompt1 = "Create a contemporary architectural pavilion";
    await composer.fill(prompt1);
    await composer.press("Enter");
    await expect(page.locator("body")).toContainText("Prepared architecture artifact", {
      timeout: 30_000,
    });
    await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/i, { timeout: 15_000 });
    const convoId = page.url().split("/c/")[1];

    // 5. Verify canonical persistence & reload restoration
    let msgsRes = await page.request.get(`/api/messages/${convoId}`);
    expect(msgsRes.status()).toBe(200);
    let msgs = (await msgsRes.json()) as Array<{ text: string; isCreatedByUser: boolean }>;
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({ isCreatedByUser: true, text: prompt1 });
    expect(msgs[1]).toMatchObject({ isCreatedByUser: false });

    await page.reload();
    await expect(page.locator("body")).toContainText(prompt1, { timeout: 30_000 });

    // 6. Model switching within the same conversation preserves conversationId & updates model_id
    const prompt2 = "Add a cantilevered roof overhang";
    const followUpRes = await page.request.post("/api/ask/openAI", {
      data: {
        text: prompt2,
        conversationId: convoId,
        model: "Opus 5.6",
      },
    });
    expect(followUpRes.status()).toBe(200);
    await followUpRes.text();

    const convoAfterSwitch = (await (await page.request.get(`/api/convos/${convoId}`)).json()) as {
      conversationId: string;
      model: string;
    };
    expect(convoAfterSwitch.conversationId).toBe(convoId);
    expect(convoAfterSwitch.model).toBe("Opus 5.6");

    // 7. Invalid model rejected with 400
    const invalidModelRes = await page.request.post("/api/ask/openAI", {
      data: { text: "Test", conversationId: convoId, model: "invalid-model-xyz" },
    });
    expect(invalidModelRes.status()).toBe(400);

    // 8. Edit endpoint works on same conversation
    const editRes = await page.request.post("/api/edit/openAI", {
      data: { text: "Refine the courtyard facade", conversationId: convoId, model: "Luna 6" },
    });
    expect(editRes.status()).toBe(200);
    await editRes.text();

    msgsRes = await page.request.get(`/api/messages/${convoId}`);
    msgs = (await msgsRes.json()) as Array<{ text: string; isCreatedByUser: boolean }>;
    expect(msgs.length).toBeGreaterThanOrEqual(6);

    // 9. Rename + reload persistence
    expect(
      (
        await page.request.post("/api/convos/update", {
          data: { arg: { conversationId: convoId, title: "Hardened Pavilion" } },
        })
      ).status(),
    ).toBe(200);
    await page.reload();
    expect(
      (await (await page.request.get(`/api/convos/${convoId}`)).json()) as { title: string },
    ).toMatchObject({ title: "Hardened Pavilion" });

    // 10. Security: invalid UUID & foreign conversation isolation
    expect((await page.request.get("/api/convos/bad-id")).status()).toBe(400);
    expect((await page.request.get("/api/messages/bad-id")).status()).toBe(400);
    const foreignId = "00000000-0000-4000-8000-000000000099";
    expect((await page.request.get(`/api/convos/${foreignId}`)).status()).toBe(404);
    expect(
      (
        await page.request.post("/api/ask/openAI/abort", {
          data: { conversationId: foreignId },
        })
      ).status(),
    ).toBe(404);

    // 11. Responsive layout & zero page errors
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(overflow).toBe(false);
    expect(pageErrors).toEqual([]);

    const outDir = join(process.cwd(), "test-results", "phase2d1-readiness");
    mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: join(outDir, `${info.project.name}-readiness.png`) });
  });
});
