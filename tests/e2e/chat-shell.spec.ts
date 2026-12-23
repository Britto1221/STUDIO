import path from "node:path";
import { expect, test } from "./local-test";

test("navigates, renames and reopens a conversation with its draft", async ({ page }, info) => {
  test.skip(process.env.E2E_LIVE === "1", "Uses the isolated local database.");
  const captures = process.env.CHAT_SCREENSHOT_DIR;
  const mobile = info.project.name === "mobile";
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);

  const menu = page.getByRole("button", { name: "Open navigation menu" });
  const sidebar = page.getByRole("complementary", { name: mobile ? "Mobile workspace drawer" : "Workspace sidebar" });
  if (mobile) {
    await menu.click();
    await expect(page.getByRole("dialog", { name: "Navigation menu" })).toBeVisible();
    if (captures) await page.screenshot({ path: path.join(captures, "mobile-navigation.png") });
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
  } else {
    await sidebar.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(sidebar.getByRole("link", { name: "Measure" })).toBeVisible();
    await sidebar.getByRole("button", { name: "Expand sidebar" }).click();
  }

  const attach = page.getByRole("button", { name: "Open attachments and tools" });
  await attach.click();
  await expect(page.getByRole("dialog", { name: "Attachments and architectural tools" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(attach).toBeFocused();

  const composer = page.getByRole("textbox", { name: "Message Studio" });
  const prompt = "Calculate staircase for floor height 3200 mm and tread 280 mm";
  await composer.fill(prompt);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/19 risers/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/app\?c=[0-9a-f-]{36}$/);
  const conversationPath = `/app${new URL(page.url()).search}`;
  await composer.fill("Keep the north elevation");
  if (mobile) await menu.click();
  const conversation = sidebar.locator(`a[href="${conversationPath}"]`);
  await expect(conversation).toHaveAttribute("aria-current", "page");
  await conversation.locator("..").getByRole("button", { name: /^Rename conversation/ }).click();
  const rename = page.getByRole("dialog", { name: "Rename conversation" });
  const title = `North elevation ${info.project.name}`;
  await rename.getByRole("textbox", { name: "Conversation name" }).fill(title);
  await rename.getByRole("button", { name: "Save name" }).click();
  await expect(conversation).toHaveText(title);
  await sidebar.getByRole("link", { name: "New chat" }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading", { name: "What are we drafting today?" })).toBeVisible();
  await expect(composer).toHaveValue("");

  if (mobile) await menu.click();
  await sidebar.getByRole("button", { name: "Search workspace and chats" }).click();
  const search = page.getByRole("dialog", { name: "Jump to" });
  await search.getByRole("combobox").fill(title);
  await search.getByRole("option", { name: title, exact: true }).click();
  await expect(composer).toHaveValue("Keep the north elevation");
  await expect(page.getByText(prompt, { exact: true })).toHaveCount(1);

  for (const [route, name, screenshot] of [
    ["measure", "Measure", "measure"],
    ["projects", "Projects", "workspace"],
    ["vision", "Vision", "vision"],
    ["creations", "Studio Creations & 3D Artifacts", "creations"],
    ["references", "References", "references"],
    ["settings", "Settings", "settings"],
  ]) {
    await page.goto(`/app/${route}`);
    await expect(page.getByRole("heading", { name, level: 1, exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow, route).toBe(false);
    if (captures) await page.screenshot({ path: path.join(captures, `${info.project.name}-${screenshot}.png`) });
  }
  expect(errors).toEqual([]);
});
