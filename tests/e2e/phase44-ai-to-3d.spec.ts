import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "./local-test";

test("Phase 4.4 — Multi-category Prompt-to-3D via LibreChatStudioShell & Artifact Viewer", async ({
  page,
}) => {
  test.skip(process.env.E2E_LIVE === "1", "Uses isolated local database.");

  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);

  const outDir = join(process.cwd(), "test-results", "general-3d", "phase-4-4");
  mkdirSync(outDir, { recursive: true });

  const prompts = [
    { key: "vehicle-coupe", text: "modern luxury sports coupe", expected: "Prepared vehicle artifact" },
    { key: "furniture-chair", text: "contemporary ergonomic lounge chair", expected: "Prepared furniture artifact" },
    { key: "architecture-pavilion", text: "contemporary architectural pavilion", expected: "Prepared architecture artifact" },
  ];

  for (const p of prompts) {
    await page.getByLabel("Ask Studio").fill(p.text);
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.getByTestId("lc-message-list")).toContainText(p.expected, {
      timeout: 20_000,
    });
    await page.screenshot({ path: join(outDir, `${p.key}.png`) });
  }
});
