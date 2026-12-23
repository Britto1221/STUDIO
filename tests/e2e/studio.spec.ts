import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./local-test";
import JSZip from "jszip";

const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
const gemini = process.env.E2E_GEMINI === "1";
const aperture = "Front window arrangement";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email!);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
}

async function createSession(page: Page, title: string) {
  await page.getByLabel("Session name", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Start session", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/vision\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

async function elevation(page: Page, revised = false) {
  const data = await page.evaluate((isRevision) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 440;
    const drawing = canvas.getContext("2d")!;
    drawing.fillStyle = "#f9f7f0";
    drawing.fillRect(0, 0, 640, 440);
    drawing.strokeStyle = "#202826";
    drawing.lineWidth = 5;

    // Elevation of an imaginary rural reading room, with a deliberately missing right window in the revision.
    drawing.strokeRect(135, 160, 370, 210);
    drawing.beginPath();
    drawing.moveTo(110, 160);
    drawing.lineTo(320, 72);
    drawing.lineTo(530, 160);
    drawing.closePath();
    drawing.stroke();
    drawing.strokeRect(178, 214, 72, 72);
    drawing.strokeRect(291, 255, 58, 115);
    if (!isRevision) drawing.strokeRect(389, 214, 72, 72);
    drawing.fillStyle = "#202826";
    drawing.font = "15px sans-serif";
    drawing.fillText("TEST FIXTURE • READING ROOM • SOUTH ELEVATION", 119, 409);
    return canvas.toDataURL("image/png").split(",")[1];
  }, revised);
  return { name: revised ? "revised-elevation.png" : "synthetic-elevation.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

async function uploadSource(page: Page) {
  const file = await elevation(page);
  await page.getByLabel("Upload source images", { exact: true }).setInputFiles(file);
  await expect(page.getByText(file.name, { exact: true })).toBeVisible();
  return file;
}

async function deleteTestSession(page: Page, title: string) {
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByText("Manage session", { exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete session", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/vision\/?$/);
}

// Live writes are enabled only with an explicitly supplied disposable account. Keep recorded artifacts away from credentials there.
if (process.env.E2E_LIVE === "1") test.use({ trace: "off", screenshot: "off", video: "off" });
test.describe("disposable Studio account", () => {
  test.skip(!email || !password, "Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD for a disposable Studio account.");

  test("creates a project, attaches a calculation and exports a protected rendering package", async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const suffix = `${testInfo.project.name}-${randomUUID().slice(0, 8)}`;
    const projectName = `E2E reading room ${suffix}`;
    const sessionName = `E2E manual elevation ${suffix}`;
    const resultName = `E2E drawing length ${suffix}`;

    const { projectPath, projectId } = await test.step("Sign in and create a project", async () => {
      await signIn(page);
      await page.goto("/app/projects");
      await page.getByRole("button", { name: "New project", exact: true }).click();
      const form = page.getByRole("dialog", { name: "New project", exact: true });
      await form.getByLabel("Name", { exact: true }).fill(projectName);
      await form.getByLabel("Typology", { exact: true }).fill("Reading room");
      await form.getByRole("button", { name: "Create project", exact: true }).click();
      await expect(page).toHaveURL(/\/app\/projects\/[0-9a-f-]{36}$/);
      await expect(page.getByRole("heading", { name: projectName, exact: true })).toBeVisible();
      const projectPath = new URL(page.url()).pathname;
      return { projectPath, projectId: projectPath.split("/").at(-1)! };
    });

    await test.step("Save a confirmed design specification", async () => {
      await page.getByRole("link", { name: "Specifications", exact: true }).click();
      await page.getByRole("button", { name: "Add specification", exact: true }).click();
      const form = page.getByRole("dialog", { name: "Add specification", exact: true });
      await form.getByLabel("Label", { exact: true }).fill("Roof span");
      await form.getByLabel("Value", { exact: true }).fill("6.2");
      await form.getByLabel("Unit (optional)", { exact: true }).fill("m");
      await form.getByLabel("Provenance", { exact: true }).selectOption("confirmed");
      await form.getByLabel("Protect against changes", { exact: true }).check();
      await form.getByRole("button", { name: "Save specification", exact: true }).click();
      await expect(form).toBeHidden();
      const spec = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Roof span", exact: true }) });
      await expect(spec.getByText("Confirmed", { exact: true })).toBeVisible();
      await expect(spec.getByText("Protected", { exact: true })).toBeVisible();
      await expect(spec.getByText("6.2 m", { exact: true })).toBeVisible();
    });

    await test.step("Calculate, save, attach, and reopen the same result", async () => {
      await page.goto("/app/measure/scale-convert");
      await page.getByLabel("Length unit", { exact: true }).selectOption("m");
      await page.getByLabel("Length", { exact: true }).fill("5.5");
      await page.getByLabel("Scale", { exact: true }).selectOption("100");
      await page.getByRole("button", { name: "Calculate", exact: true }).click();
      await expect(page.getByText("55 mm", { exact: true })).toBeVisible();
      await page.getByLabel("Result name (optional)", { exact: true }).fill(resultName);
      await page.getByRole("button", { name: "Save to history", exact: true }).click();
      await expect(page.getByText("Calculation saved to history.", { exact: true })).toBeVisible();
      await page.getByLabel("Project", { exact: true }).selectOption(projectId);
      await page.getByRole("button", { name: "Attach to project", exact: true }).click();
      await expect(page.getByText("Calculation attached to project and saved in history.", { exact: true })).toBeVisible();

      await page.getByRole("link", { name: "History", exact: true }).click();
      const entry = page.getByRole("link", { name: new RegExp(resultName) });
      await expect(entry).toHaveCount(1);
      await entry.click();
      await expect(page.getByText("55 mm", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Project", { exact: true })).toHaveValue(projectId);
      await page.goto(projectPath);
      await expect(page.getByRole("heading", { name: "Calculator results", exact: true })).toBeVisible();
      await expect(page.getByText(resultName, { exact: true })).toBeVisible();
    });

    await test.step("Upload the synthetic elevation, preserve a region, and prepare the image locally", async () => {
      await page.goto(`${projectPath}/specifications`);
      await page.getByRole("link", { name: "Start a linked Vision session", exact: true }).click();
      await expect(page.getByLabel("Project (optional)", { exact: true })).toHaveValue(projectId);
      await createSession(page, sessionName);
      await uploadSource(page);
      await page.getByLabel("What do you want?", { exact: true }).fill("Add a muted ochre wall finish in soft morning light.");

      await page.getByText("Edit the sketch and regions", { exact: true }).click();
      const regions = page.getByRole("region", { name: "Image constraints" });
      await regions.getByRole("button", { name: "Add centred rectangle", exact: true }).click();
      await regions.getByLabel("Element label", { exact: true }).fill(aperture);
      await regions.getByLabel("Treatment", { exact: true }).selectOption("preserve");
      await expect(regions.getByRole("button", { name: /Front window arrangement · Preserve/ })).toBeVisible();

      await page.getByText("Advanced settings", { exact: true }).click();
      await page.getByText("Prepare reference images", { exact: true }).click();
      await page.getByText("Advanced preparation", { exact: true }).click();
      const prepare = page.getByRole("region", { name: "Prepare references" });
      await prepare.getByLabel("Adjustment", { exact: true }).selectOption("grayscale");
      await prepare.getByRole("button", { name: "Apply adjustment", exact: true }).click();
      await expect(prepare.getByRole("img", { name: "Cleaned reference", exact: true })).toBeVisible({ timeout: 30_000 });
      await expect(prepare.getByRole("img", { name: "Protected-region mask", exact: true })).toBeVisible();
    });

    await test.step("Compile, validate ZIP contents, and restore the saved session after reload", async () => {
      await page.getByRole("button", { name: "Build the brief from my request", exact: true }).click();
      const enhanced = page.getByLabel("Enhanced prompt", { exact: true });
      await expect(enhanced).toHaveValue(/muted ochre wall finish/i);
      await expect(enhanced).toHaveValue(/Roof span[^\n]+6\.2 m/i);
      await expect(enhanced).toHaveValue(/Front window arrangement/i);

      await page.getByText("Downloads and prompt versions", { exact: true }).click();
      const [download] = await Promise.all([
        page.waitForEvent("download"), page.getByRole("button", { name: "Rendering ZIP", exact: true }).click(),
      ]);
      expect(download.suggestedFilename()).toBe("studio-rendering-package.zip");
      const zip = await JSZip.loadAsync(await readFile((await download.path())!));
      expect(Object.keys(zip.files)).toEqual(expect.arrayContaining([
        "enhanced-prompt.txt", "architectural-constraints.txt", "design-specifications.json",
        "references/source-1-synthetic-elevation.png", "references/cleaned.png", "references/mask-protected.png",
      ]));
      expect(await zip.file("architectural-constraints.txt")!.async("string")).toMatch(/Front window arrangement/i);
      expect(await zip.file("enhanced-prompt.txt")!.async("string")).toMatch(/muted ochre wall finish/i);
      await download.delete();

      await expect(page.getByText("Saved", { exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("heading", { name: sessionName, exact: true })).toBeVisible();
      await expect(page.getByLabel("Enhanced prompt", { exact: true })).toHaveValue(/Front window arrangement/i);
    });

    await test.step("Remove the synthetic session and project", async () => {
      await deleteTestSession(page, sessionName);
      await page.goto(projectPath);
      await expect(page.getByRole("heading", { name: projectName, exact: true })).toBeVisible();
      const properties = page.locator("section").filter({ has: page.getByRole("heading", { name: "Properties", exact: true }) });
      await properties.getByRole("button", { name: "Delete", exact: true }).click();
      const confirm = page.getByRole("dialog", { name: `Delete "${projectName}"?`, exact: true });
      await confirm.getByRole("button", { name: "Delete permanently", exact: true }).click();
      await expect(page).toHaveURL(/\/app\/projects\/?$/);
    });

    await test.step("Verify Imperial Measure output formatting and diagram captions", async () => {
      await page.goto("/app/settings");
      await page.getByLabel("Preferred units", { exact: true }).selectOption("imperial");
      await page.getByRole("button", { name: "Save profile", exact: true }).click();
      await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();

      try {
        await page.goto("/app/measure/staircase");
        await page.getByLabel("Floor-to-floor height", { exact: true }).fill("120");
        await page.getByLabel("Desired riser height", { exact: true }).fill("6");
        await page.getByLabel("Tread depth", { exact: true }).fill("11");
        await page.getByLabel("Stair width", { exact: true }).fill("42");
        await page.getByRole("button", { name: "Calculate", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Calculation steps (Metric SI base)", exact: true })).toBeVisible();
        await expect(page.getByText("Diagram dimensions shown in Metric SI base units; converted imperial outputs appear above.", { exact: true })).toBeVisible();
        await expect(page.locator("dl dd").filter({ hasText: /\(.*mm\)/ }).first()).toBeVisible();
      } finally {
        await page.goto("/app/settings");
        await page.getByLabel("Preferred units", { exact: true }).selectOption("metric");
        await page.getByRole("button", { name: "Save profile", exact: true }).click();
        await expect(page.getByText("Profile saved.", { exact: true })).toBeVisible();
      }
    });

    // Sign-out lives in Settings on every screen size (the phone shell has no sign-out button).
    await page.goto("/app/settings");
    await page.getByRole("main").getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/login\/?$/);
    await page.goto(projectPath);
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test("analyses an elevation and generates a correction for a removed window", async ({ page }) => {
    test.skip(!gemini, "Set E2E_GEMINI=1 to run the live Gemini journey.");
    test.setTimeout(240_000);
    const name = `E2E Gemini elevation ${randomUUID().slice(0, 8)}`;
    await signIn(page);
    await page.goto("/app/vision");
    await createSession(page, name);
    await uploadSource(page);
    await page.getByLabel("What do you want?", { exact: true }).fill("Render this elevation. Preserve the roofline and both front window openings. If the surface finish or view needs clarification, ask before choosing it.");
    await expect(page.getByRole("button", { name: "Analyse references", exact: true }), "Enable Gemini and grant consent for the disposable account.").toBeEnabled();

    const [analysis] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith("/api/vision/analyze"), { timeout: 75_000 }),
      page.getByRole("button", { name: "Analyse references", exact: true }).click(),
    ]);
    expect(analysis.ok(), `Analysis returned HTTP ${analysis.status()}`).toBe(true);
    await expect(page.getByRole("heading", { name: "Analysis", exact: true })).toBeVisible();
    const questions = await page.getByRole("button", { name: "Unspecified", exact: true }).all();
    for (const question of questions) await question.click();
    await page.getByLabel("Protect these elements", { exact: true }).fill("Both front window openings");
    const [resolution] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith("/api/vision/resolve"), { timeout: 75_000 }),
      page.getByRole("button", { name: "Resolve and compile", exact: true }).click(),
    ]);
    expect(resolution.ok(), `Resolution returned HTTP ${resolution.status()}`).toBe(true);
    await expect(page.getByLabel("Enhanced prompt", { exact: true })).toHaveValue(/front window/i);

    await page.getByRole("button", { name: "Check generated result", exact: true }).click();
    await page.getByLabel("Generated image", { exact: true }).setInputFiles(await elevation(page, true));
    await page.getByLabel("What looks wrong? (optional)", { exact: true }).fill("The original has two windows. The revised drawing removed the right-hand window. Restore it in its original place.");
    const [verification] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith("/api/vision/verify"), { timeout: 75_000 }),
      page.getByRole("button", { name: "Compare with the original", exact: true }).click(),
    ]);
    expect(verification.ok(), `Verification returned HTTP ${verification.status()}`).toBe(true);
    await expect(page.getByText("deviation", { exact: true }).first()).toBeVisible();
    await expect(page.getByLabel("Targeted correction prompt", { exact: true })).toHaveValue(/window/i);
    await deleteTestSession(page, name);
  });
});
