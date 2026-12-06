import { expect, test } from "./local-test";

test("starts and reopens a project-linked chat", async ({ page }) => {
  test.skip(process.env.E2E_LIVE === "1", "Creates a project in the isolated local database.");
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await page.goto("/app/projects");
  await page.getByRole("button", { name: "New project", exact: true }).click();
  const form = page.getByRole("dialog", { name: "New project", exact: true });
  const name = "Reading Room Project Chat";
  await form.getByLabel("Name", { exact: true }).fill(name);
  await form.getByRole("button", { name: "Create project", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]{36}$/);
  const projectPath = new URL(page.url()).pathname;
  await page.getByRole("link", { name: "Start project chat" }).click();
  await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", projectPath);
  const prompt = "Calculate staircase for floor height 3200 mm and tread 280 mm";
  await page.getByLabel("Message Studio").fill(prompt);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page).toHaveURL(/\/app\?c=[0-9a-f-]{36}$/);
  await page.reload();
  await expect(page.getByText(prompt, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("href", projectPath);
});

test("keeps a chat after reload and confirms deletion", async ({ page }, testInfo) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);

  const prompt = "Calculate staircase for floor height 3200 mm and tread 280 mm";
  await page.getByPlaceholder("Ask me anything...").fill(prompt);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/19 risers/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/app\?c=[0-9a-f-]+/);
  const conversationId = new URL(page.url()).searchParams.get("c");
  expect(conversationId).toBeTruthy();
  await page.reload();
  await expect(page.getByText(prompt, { exact: true })).toBeVisible();
  await expect(page.getByText(/19 risers/i).first()).toBeVisible();
  await page.getByLabel("Message Studio").fill("An unfinished design brief");
  await page.reload();
  await expect(page.getByLabel("Message Studio")).toHaveValue("An unfinished design brief");
  await page.getByLabel("Message Studio").clear();
  await page.locator('input[type="file"][accept="image/*"][multiple]').setInputFiles({
    name: "plan.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5l0AAAAASUVORK5CYII=", "base64"),
  });
  await expect(page.getByRole("button", { name: "Remove plan.png" })).toBeVisible();
  await page.getByLabel("Message Studio").fill("Describe this drawing");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/Chat cannot read these attachments yet/i)).toBeVisible();
  await page.reload();
  await expect(page.getByRole("img", { name: "plan.png" })).toBeVisible();

  if (testInfo.project.name === "mobile") await page.getByRole("button", { name: "Open navigation menu" }).click();
  const sidebar = page.getByRole("complementary", { name: testInfo.project.name === "mobile" ? "Mobile workspace drawer" : "Workspace sidebar" });
  const item = sidebar.locator(`a[href="/app?c=${conversationId}"]`);
  await expect(item).toBeVisible();
  if (testInfo.project.name !== "mobile") await item.focus();
  const remove = item.locator("..").getByRole("button", { name: /^Delete conversation Calculate staircase/ });
  page.once("dialog", (dialog) => dialog.dismiss());
  await remove.click();
  await expect(item).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await remove.click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await expect(page.getByText(prompt, { exact: true })).toHaveCount(0);
});
