import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "./local-test";
import sharp from "sharp";
import { elementsFromLayout } from "../../src/lib/vision/layout-elements";
import { planLayout } from "../../src/lib/vision/layout";
import type { Analysis, Geometry } from "../../src/lib/vision/schemas";

const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
const local = process.env.E2E_LOCAL_LAYOUT === "1";
test.use({ trace: "off", screenshot: "off", video: "off" });

test("reviews a layout, builds actual openings, and saves and exports the model", async ({ page }, info) => {
  test.skip(!local || !email || !password, "Requires the isolated Supabase stand-in and its test account.");
  test.setTimeout(210_000);

  const layout = planLayout({
    walls: [
      { a: [0.12, 0.12], b: [0.88, 0.12], outer: true, through: null },
      { a: [0.88, 0.12], b: [0.88, 0.88], outer: true, through: null },
      { a: [0.88, 0.88], b: [0.12, 0.88], outer: true, through: null },
      { a: [0.12, 0.88], b: [0.12, 0.12], outer: true, through: null },
      { a: [0.55, 0.12], b: [0.55, 0.88], outer: false, through: null },
    ],
    ovals: [], stairs: [],
    openings: [{ at: [0.55, 0.45], kind: "door" }, { at: [0.35, 0.12], kind: "window", ends: [[0.3, 0.12], [0.4, 0.12]] }],
    labels: [
      { text: "Reading room", at: [0.34, 0.48], target: [0.34, 0.48], arrow: false },
      { text: "Entry hall", at: [0.7, 0.48], target: [0.7, 0.48], arrow: false },
    ],
  }, 0, 1);
  const fixture: Analysis = {
    imageKind: "floor_plan", drawingType: "Floor plan", recommendedMode: "custom", designIntent: "Build an editable reading room and entry hall.",
    requestedChanges: [], elements: elementsFromLayout(layout), relationships: [], scale: { present: false, note: "" },
    visibleDimensions: [], uncertainDimensions: [], missingInformation: [], conflicts: [], questions: [], preparation: [],
    visualisationRequirements: [], limitations: [], ignoredInstructions: [], layouts: [layout],
    sources: [{ imageIndex: 0, view: "plan", level: "Ground floor", sameDrawingAs: null, sameBuildingAs: null, evidence: "Synthetic browser fixture." }],
  };
  await page.route("**/api/vision/analyze", (route) => route.fulfill({ json: { ok: true, data: fixture } }));
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email!);
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/[/]app[/]?$/);

  await page.goto("/app/settings");
  const ai = page.getByRole("switch", { name: "AI processing" });
  if (await ai.getAttribute("aria-checked") !== "true") {
    await ai.click();
    await page.getByRole("button", { name: "I understand, turn on" }).click();
    await expect(ai).toHaveAttribute("aria-checked", "true");
  }
  await page.goto("/app/projects");
  await page.getByRole("button", { name: "New project", exact: true }).click();
  const project = page.getByRole("dialog", { name: "New project", exact: true });
  await project.getByLabel("Name", { exact: true }).fill(`Layout verification ${randomUUID().slice(0, 8)}`);
  await project.getByRole("button", { name: "Create project", exact: true }).click();
  await expect(page).toHaveURL(/[/]app[/]projects[/][0-9a-f-]{36}$/);
  const projectPath = new URL(page.url()).pathname;
  await page.goto(`${projectPath}/specifications`);
  await page.getByRole("link", { name: "Start a linked Vision session", exact: true }).click();
  await page.getByLabel("Session name", { exact: true }).fill("Reading room layout");
  await page.getByRole("button", { name: "Start session", exact: true }).click();
  await expect(page).toHaveURL(/[/]app[/]vision[/][0-9a-f-]{36}$/);

  const drawing = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
    <rect width="500" height="500" fill="#fff9ef"/><path d="M60 60H440V440H60Z M275 60V208 M275 242V440" fill="none" stroke="#232926" stroke-width="6"/>
    <path d="M150 60h50 M275 242h35 A35 35 0 0 0 275 207" fill="none" stroke="#46737c" stroke-width="3"/>
    <g font-family="Arial" font-size="17" fill="#232926"><text x="115" y="240">Reading room</text><text x="310" y="240">Entry hall</text></g>
  </svg>`);
  await page.getByLabel("Upload source images", { exact: true }).setInputFiles({
    name: "reading-room-plan.png", mimeType: "image/png", buffer: await sharp(drawing).png().toBuffer(),
  });
  await expect(page.getByText("reading-room-plan.png", { exact: true }).first()).toBeVisible();
  await page.getByLabel("What do you want?").fill("Build an editable 3D model. Preserve the floor plan. Create an A4 landscape competition presentation sheet.");
  await page.getByRole("button", { name: "Understand the references", exact: true }).first().click();
  const review = page.getByRole("region", { name: "Review the floor plan" });
  await expect(review.getByRole("img", { name: "reading-room-plan.png" })).toBeVisible();
  await expect(review.locator("path")).toHaveCount(2);
  const chart = review.getByRole("img", { name: "Plan walls, rooms and openings" });
  const rect = (await chart.boundingBox())!;
  await review.getByRole("button", { name: "Add partition", exact: true }).click();
  await chart.click({ position: { x: rect.width * 0.55, y: rect.height * 0.68 } });
  await chart.click({ position: { x: rect.width * 0.88, y: rect.height * 0.68 } });
  await expect(review.locator("path")).toHaveCount(3);
  await review.screenshot({ path: info.outputPath("plan-review.png") });

  const section = page.getByRole("region", { name: "The model" });
  await section.getByRole("button", { name: "Build the model", exact: true }).click();
  await page.route("**/api/vision/edit", (route) => route.fulfill({ json: { ok: true, data: {
    operations: [{
      kind: "add_form", id: "entry-canopy-e2e", name: "Entry canopy", formKind: "sweep", role: "canopy", base: 0,
      spineCurve: "polyline", points: [[1, 2], [3, 2]], width: 1.2, height: 0.2,
    }], summary: "Add an entry canopy.", unsupported: [],
  } } }));
  const assistant = page.locator('section[aria-labelledby="change-assistant"]');
  await assistant.getByLabel("Describe the change", { exact: true }).fill("Add an entry canopy.");
  await assistant.getByRole("button", { name: "Preview the change", exact: true }).click();
  await expect(assistant.getByText("Added canopy form Entry canopy.", { exact: true })).toBeVisible({ timeout: 15_000 });
  await assistant.getByRole("button", { name: "Apply the change", exact: true }).click();

  if (info.project.name === "desktop") {
    await page.locator("summary").filter({ hasText: "Presentation sheet" }).click();
    const modelImage = page.getByRole("img", { name: "Exterior view generated from the current model" });
    await expect(modelImage).toBeVisible({ timeout: 45_000 });
    const elevation = page.getByRole("img", { name: "Front elevation generated from the current model" });
    await expect(elevation).toBeVisible();
    await elevation.evaluate((image: HTMLImageElement) => image.decode());
    expect(await elevation.getAttribute("src")).not.toEqual(await modelImage.getAttribute("src"));
    await expect(page.getByRole("img", { name: "Overhead model view with roof hidden" })).toBeVisible();
    const board = page.getByRole("article", { name: "Sheet preview" });
    await expect(board.getByText(/Model-derived:.*walls/)).toBeVisible();
    await expect(board.getByText(/Modelled spaces:/)).toBeVisible();
    await page.getByLabel("Edit section").selectOption("exterior");
    await page.getByLabel("Exterior visualisation", { exact: true }).fill("Model-derived exterior view.");
    await expect(modelImage).toBeVisible();
    const range = await modelImage.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = 64; canvas.height = 48;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let min = 255, max = 0;
      for (let i = 0; i < pixels.length; i += 4) { min = Math.min(min, pixels[i]); max = Math.max(max, pixels[i]); }
      return max - min;
    });
    expect(range).toBeGreaterThan(20);
    const sheetEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download PNG", exact: true }).click();
    const sheetPng = await readFile((await (await sheetEvent).path())!);
    await writeFile(info.outputPath("model-linked-sheet.png"), sheetPng);
    await info.attach("Model-linked sheet", { body: sheetPng, contentType: "image/png" });
    expect((await sharp(sheetPng).metadata()).format).toBe("png");
    const pdfEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download PDF", exact: true }).click();
    const pdfBytes = await readFile((await (await pdfEvent).path())!);
    await writeFile(info.outputPath("model-linked-sheet.pdf"), pdfBytes);
    await info.attach("Model-linked sheet PDF", { body: pdfBytes, contentType: "application/pdf" });
    const pdf = pdfBytes.toString("latin1");
    expect(pdf).toMatch(/^%PDF-/);
    expect(pdf).toMatch(/\/Subtype\s*\/Image\b/);
  }

  const downloadJson = page.waitForEvent("download");
  await section.getByRole("button", { name: "Download editable model data" }).click();
  const json = await downloadJson;
  const model = JSON.parse(await readFile((await json.path())!, "utf8")) as Geometry;
  expect(model.rooms).toHaveLength(3);
  expect(model.openings.map((opening) => opening.kind)).toEqual(["door", "window"]);
  expect(model.forms).toMatchObject([{ id: "entry-canopy-e2e", kind: "sweep", label: "Entry canopy", provenance: "confirmed" }]);

  const viewer = page.getByRole("region", { name: "3D reference" });
  await expect(viewer.locator("canvas")).toBeVisible();
  await expect(page.getByRole("button", { name: "Render still", exact: true })).toBeVisible();
  await viewer.getByLabel("View", { exact: true }).selectOption("axonometric");
  await viewer.locator("canvas").screenshot({ path: info.outputPath("model-axonometric.png") });
  const glbEvent = page.waitForEvent("download");
  await section.getByRole("button", { name: "Export 3D model (GLB)" }).click();
  const glb = await glbEvent;
  const bytes = await readFile((await glb.path())!);
  expect(bytes.subarray(0, 4).toString()).toBe("glTF");
  expect(bytes.readUInt32LE(4)).toBe(2);
  expect(bytes.readUInt32LE(8)).toBe(bytes.length);
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + jsonLength).trim());
  expect(gltf.nodes.some((node: { name?: string }) => node.name === "Entry canopy")).toBe(true);

  page.once("dialog", (dialog) => dialog.accept());
  await section.getByRole("button", { name: "Save to project", exact: true }).click();
  await expect(section.getByText("Saved to the project", { exact: true })).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(section.getByText("Saved to the project", { exact: true })).toBeVisible();
  await expect(review).toBeVisible({ timeout: 15_000 });
  await expect(review.locator("path")).toHaveCount(3);
  const savedJsonEvent = page.waitForEvent("download");
  await section.getByRole("button", { name: "Download editable model data" }).click();
  const savedJson = await savedJsonEvent;
  const savedModel = JSON.parse(await readFile((await savedJson.path())!, "utf8")) as Geometry;
  expect(savedModel.forms).toMatchObject([{ id: "entry-canopy-e2e", kind: "sweep" }]);

  if (info.project.name === "desktop") {
    await assistant.getByLabel("Limit the change to").selectOption("entry-canopy-e2e");
    await viewer.getByLabel("Start width (m)", { exact: true }).fill("1.6");
    await viewer.getByRole("button", { name: "Update form dimensions", exact: true }).click();
    await expect(section.getByRole("button", { name: "Save to project", exact: true })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await section.getByRole("button", { name: "Save to project", exact: true }).click();
    await expect(section.getByText("Saved to the project", { exact: true })).toBeVisible();
    const history = section.getByRole("region", { name: "Earlier versions" });
    await history.getByRole("button", { name: "Show earlier versions", exact: true }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await history.getByRole("button", { name: "Restore this version", exact: true }).first().click();
    await expect(history.getByText("Restored. The restored model is now the reviewed model for this project.")).toBeVisible({ timeout: 30_000 });
    const restoredEvent = page.waitForEvent("download");
    await section.getByRole("button", { name: "Download editable model data" }).click();
    const restored = JSON.parse(await readFile((await (await restoredEvent).path())!, "utf8")) as Geometry;
    expect(restored.forms).toMatchObject([{ id: "entry-canopy-e2e", kind: "sweep", width: 1.2 }]);
  }

  await section.getByRole("tab", { name: "Pascal preview" }).click();
  const pascalViewport = section.locator("[data-pascal-viewer]");
  await pascalViewport.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await expect(section.getByTestId("pascal-preview-status")).toHaveText("Scene ready.", { timeout: 35_000 });
  await expect(section.getByRole("list", { name: "Drawn by Studio inside the Pascal view" })).toContainText("parametric_sweep");
  const box = await pascalViewport.boundingBox();
  expect(box).not.toBeNull();
  await page.screenshot({
    path: info.outputPath("model-pascal.png"), animations: "disabled", timeout: 25_000,
    clip: { x: Math.max(0, box!.x), y: Math.max(0, box!.y),
      width: Math.min(box!.width, page.viewportSize()!.width - Math.max(0, box!.x)),
      height: Math.min(box!.height, page.viewportSize()!.height - Math.max(0, box!.y)) },
  });
});
