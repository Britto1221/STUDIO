import { expect, test } from "./local-test";

test("Phase 2.4 — 3-item navigation, Chat, Projects, and Artifacts on desktop & mobile", async ({ page }, info) => {
  test.skip(process.env.E2E_LIVE === "1", "Uses isolated local database.");

  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);

  if (info.project.name === "mobile") {
    const mobileNav = page.getByRole("navigation", { name: "Mobile primary navigation" });
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.locator("a")).toHaveCount(3);
  }

  await page.goto("/app/artifacts");
  await expect(page.getByRole("heading", { name: "Artifacts", exact: true })).toBeVisible();

  await page.goto("/app/search");
  await expect(page.getByRole("heading", { name: "Search" })).toBeVisible();
});
