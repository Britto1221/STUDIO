import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, test } from "./local-test";

test("reopens a project journal with its tasks, milestone, notes, feedback and file", async ({ page }, info) => {
  test.skip(process.env.E2E_LIVE === "1", "Uses the isolated local database and storage.");
  test.setTimeout(120_000);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await page.goto("/app/projects");
  await page.getByRole("button", { name: "New project", exact: true }).click();
  const project = page.getByRole("dialog", { name: "New project", exact: true });
  await project.getByLabel("Name", { exact: true }).fill(`Courtyard journal ${info.project.name} ${randomUUID().slice(0, 6)}`);
  await project.getByRole("button", { name: "Create project", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]{36}$/);

  const tabs = page.getByRole("navigation", { name: "Project sections" });
  const tasks = page.locator("#tasks");
  await tasks.getByRole("textbox", { name: "New task title" }).fill("Review the entry sequence");
  await tasks.getByRole("button", { name: "Add", exact: true }).click();
  await tasks.getByRole("button", { name: "Add subtask to Review the entry sequence" }).click();
  await tasks.getByRole("textbox", { name: "Subtask title" }).fill("Check the canopy");
  await tasks.getByRole("button", { name: "Add", exact: true }).last().click();
  await tasks.getByRole("checkbox", { name: 'Mark "Check the canopy" done' }).click();
  await expect(tasks.getByRole("checkbox", { name: 'Mark "Check the canopy" not done' })).toBeChecked();
  const milestones = page.locator("section").filter({ has: page.getByRole("heading", { name: "Milestones and deadlines", exact: true }) });
  await milestones.getByRole("textbox", { name: "Milestone title" }).fill("Courtyard pin-up");
  await milestones.getByLabel("Milestone date").fill("2027-01-15");
  await milestones.getByRole("button", { name: "Add", exact: true }).click();
  await expect(milestones.getByText("Courtyard pin-up", { exact: true })).toBeVisible();
  await page.reload();
  await expect(tasks.getByRole("checkbox", { name: 'Mark "Check the canopy" not done' })).toBeChecked();
  await expect(milestones.getByText("Courtyard pin-up", { exact: true })).toBeVisible();

  await tabs.getByRole("link", { name: "Notes" }).click();
  await page.getByRole("button", { name: "New note" }).click();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Entry sketch");
  await page.getByRole("textbox", { name: "Note", exact: true }).fill("Keep the service route independent.");
  await page.getByRole("button", { name: "Save note" }).click();
  await expect(page.getByText("All changes saved")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Note", exact: true })).toHaveValue("Keep the service route independent.");
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Note history" })).toBeVisible();
  await page.keyboard.press("Escape");

  await tabs.getByRole("link", { name: "Feedback" }).click();
  await page.getByRole("button", { name: "Record feedback", exact: true }).click();
  const feedback = page.getByRole("dialog", { name: "Record faculty feedback" });
  await feedback.getByLabel("Review date", { exact: true }).fill("2026-12-10");
  await feedback.getByRole("textbox", { name: "Feedback", exact: true }).fill("Check sightlines from the entrance.");
  await feedback.getByRole("textbox", { name: "Required correction" }).fill("Keep the eastern bay clear.");
  await feedback.getByRole("button", { name: "Record feedback", exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const editFeedback = page.getByRole("dialog", { name: "Edit correction" });
  await expect(editFeedback.getByLabel("Review date", { exact: true })).toHaveValue("2026-12-10");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Mark resolved", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reopen", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Keep the eastern bay clear.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reopen", exact: true })).toBeVisible();

  await tabs.getByRole("link", { name: "Files" }).click();
  const contents = "Courtyard drawing notes\n";
  await page.getByLabel("File", { exact: true }).setInputFiles({
    name: "courtyard.txt", mimeType: "text/plain", buffer: Buffer.from(contents),
  });
  await page.getByRole("button", { name: "Upload file" }).click();
  const file = page.getByRole("listitem").filter({ hasText: "courtyard.txt" });
  await file.getByRole("button", { name: "Rename", exact: true }).click();
  const rename = page.getByRole("dialog", { name: "Rename file" });
  await rename.getByRole("textbox", { name: "File name" }).fill("courtyard-notes.txt");
  await rename.getByRole("button", { name: "Save name", exact: true }).click();
  await expect(page.getByText("courtyard-notes.txt", { exact: true })).toBeVisible();
  await page.reload();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("listitem").filter({ hasText: "courtyard-notes.txt" }).getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("courtyard-notes.txt");
  expect(await readFile((await download.path())!, "utf8")).toBe(contents);
  await download.delete();
});
