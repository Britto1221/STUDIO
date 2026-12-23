import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import sharp from "sharp";
import type { Geometry } from "../../src/lib/vision/schemas";
import type { ConstructionPlan } from "../../src/lib/vision/construction-schema";
import { architecturalFixtures, fixtureAnalysis } from "../fixtures/architecture/scenes";
import { stressBenchmarks } from "../fixtures/architecture/stress";
import { expect, test } from "./local-test";

const local = process.env.E2E_LOCAL_LAYOUT === "1";
const hardwareChrome = local && process.env.E2E_RENDER_CHROMIUM_CHANNEL === "chrome";
const reflectingBasin: NonNullable<ConstructionPlan["components"]>[number] = {
  label: "Reflecting basin", type: "landscape", shape: "water-basin", level: 0, at: [5, -3], width: 3, depth: 1.6,
  height: 0.35, finish: { material: "stone" },
};
test.use({
  ...(hardwareChrome ? { channel: "chrome", launchOptions: { chromiumSandbox: true } }
    : local && process.env.E2E_SYNTHETIC_WEBGPU_ADAPTER === "swiftshader"
    ? { launchOptions: { chromiumSandbox: true, args: ["--use-webgpu-adapter=swiftshader", "--enable-unsafe-webgpu", "--enable-unsafe-swiftshader"] } } : {}),
});

async function openConstruction(page: Page, fixture: (typeof architecturalFixtures)[number]) {
  await page.route("**/api/vision/analyze", (route) => {
    if (!fixture.inputs.length) expect(route.request().postDataJSON().images).toEqual([]);
    return route.fulfill({ json: { ok: true, data: fixtureAnalysis(fixture) } });
  });
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await page.goto("/app/settings");
  const ai = page.getByRole("switch", { name: "AI processing" });
  if (await ai.getAttribute("aria-checked") !== "true") {
    await ai.click();
    await page.getByRole("button", { name: "I understand, turn on" }).click();
    await expect(ai).toHaveAttribute("aria-checked", "true");
  }
  await page.goto("/app/vision");
  await page.getByLabel("Session name", { exact: true }).fill(`${fixture.plan.title} ${randomUUID().slice(0, 6)}`);
  await page.getByRole("button", { name: "Start session", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/vision\/[0-9a-f-]{36}$/, { timeout: 25_000 });
  const images = await Promise.all(fixture.inputs.map(async ({ name, drawing }) => ({
    name, mimeType: "image/png", buffer: await sharp(Buffer.from(drawing)).png().toBuffer(),
  })));
  if (images.length) await page.getByLabel("Upload source images", { exact: true }).setInputFiles(images);
  for (const image of images) await expect(page.getByText(image.name, { exact: true }).first()).toBeVisible();
  await page.getByLabel("What do you want?").fill(images.length
    ? `Build the complete ${fixture.plan.title.toLowerCase()} as drawn.`
    : `Design a ${fixture.plan.title.toLowerCase()} from my written brief.`);
  await page.getByRole("button", { name: images.length ? "Understand the references" : "Understand the brief", exact: true }).first().click();
  const section = page.getByRole("region", { name: "The model" });
  await section.getByRole("button", { name: "Build the model", exact: true }).click();
  const viewer = page.getByRole("region", { name: "3D reference" });
  await expect(viewer.locator("canvas")).toBeVisible({ timeout: 60_000 });
  return { section, viewer };
}

test("composes a jury sheet from the authored multiplex cinema model", async ({ page }, info) => {
  test.skip(!local || info.project.name !== "desktop", "Uses the local authored cinema fixture.");
  test.setTimeout(180_000);
  const cinema = stressBenchmarks.find(({ id }) => id === "multiplex-cinema")!;
  const { section } = await openConstruction(page, { ...architecturalFixtures[0], inputs: [], plan: cinema.plan });
  const modelDownload = page.waitForEvent("download");
  await section.getByRole("button", { name: "Download editable model data" }).click();
  const model = JSON.parse(await readFile((await (await modelDownload).path())!, "utf8")) as Geometry;
  expect(model.forms?.filter((form) => form.kind === "component" && form.component.type === "seating")).toHaveLength(3);
  expect(model.stairs?.length).toBeGreaterThan(0);
  await page.locator("summary").filter({ hasText: "Presentation sheet" }).click();
  await expect(page.getByRole("img", { name: "Exterior view generated from the current model" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("img", { name: "Front elevation generated from the current model" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Overhead model view with roof hidden" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Section through the centre of the current model" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Axonometric model view with roof hidden" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Eye-level interior generated from the current model" })).toBeVisible();
  for (const format of ["PNG", "PDF"] as const) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: `Download ${format}`, exact: true }).click();
    const bytes = await readFile((await (await download).path())!);
    if (format === "PNG") expect((await sharp(bytes).metadata()).format).toBe("png");
    else expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    await writeFile(info.outputPath(`multiplex-jury.${format.toLowerCase()}`), bytes);
  }
});

for (const fixture of architecturalFixtures) test(`constructs and exports the ${fixture.id} reference fixture`, async ({ page }, info) => {
  test.skip(!local || info.project.name === "tablet" || (info.project.name === "mobile" && fixture.id !== "freeform"),
    "Four desktop fixtures and one mobile fixture against the isolated stand-in.");
  test.setTimeout(150_000);
  const { section, viewer } = await openConstruction(page, fixture);
  const pending = page.waitForEvent("download");
  await section.getByRole("button", { name: "Download editable model data" }).click();
  const model = JSON.parse(await readFile((await (await pending).path())!, "utf8")) as Geometry;
  expect(model.walls).toHaveLength(fixture.truth.walls);
  expect(model.openings).toHaveLength(fixture.truth.openings);
  expect((model.forms ?? []).map(({ label }) => label)).toEqual(fixture.truth.forms);
  expect(model.walls.some((wall) => Boolean(wall.curveOffset))).toBe(Boolean(fixture.truth.curved));
  const span = (coordinate: 0 | 1) => {
    const values = model.walls.flatMap(({ a, b }) => [a[coordinate], b[coordinate]]);
    return Math.max(...values) - Math.min(...values);
  };
  expect([span(0), span(1)]).toEqual(fixture.truth.dimensions);
  expect(model.walls.some((wall) => wall.provenance === "inferred")).toBe(true);

  if (fixture.inputs.length > 1) {
    await viewer.getByLabel("Compare with a reference").selectOption({ index: 2 });
    await expect(viewer.getByRole("img", { name: fixture.inputs[1].name })).toBeVisible();
    await expect(viewer.getByLabel("View", { exact: true })).toHaveValue("rear");
    await expect(viewer.getByText(/elements linked to this reference/)).toBeVisible();
    await viewer.getByLabel("Compare with a reference").selectOption("");
  }

  await viewer.getByLabel("View", { exact: true }).selectOption("axonometric");
  await viewer.getByLabel("Show roof or ceiling", { exact: true }).check();
  const previewEvent = page.waitForEvent("download");
  const previewButton = viewer.getByRole("button", { name: "Download preview PNG", exact: true });
  if (info.project.name === "mobile") await previewButton.tap();
  else await previewButton.click();
  const preview = await previewEvent;
  await preview.saveAs(info.outputPath(`${fixture.id}-preview.png`));
  const stats = await sharp((await preview.path())!).stats();
  expect(stats.channels.slice(0, 3).some((channel) => channel.stdev > 8)).toBe(true);

  if (info.project.name === "mobile") {
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await previewButton.scrollIntoViewIfNeeded();
      const layout = await page.evaluate(() => ({ width: document.documentElement.clientWidth, content: document.documentElement.scrollWidth }));
      expect(layout.content).toBeLessThanOrEqual(layout.width + 1);
      await viewer.locator("canvas").screenshot({ path: info.outputPath(`${width}px.png`) });
    }
    await viewer.getByLabel("View", { exact: true }).selectOption("perspective");
    const canvas = viewer.locator("canvas");
    await canvas.scrollIntoViewIfNeeded();
    const before = await canvas.screenshot();
    const rectangle = (await canvas.boundingBox())!;
    const x = Math.round(rectangle.x + rectangle.width / 2), y = Math.round(rectangle.y + rectangle.height / 2);
    const touch = await page.context().newCDPSession(page);
    try {
      await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 36, y: y + 18 }] });
      await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } finally {
      await touch.detach();
    }
    const after = await canvas.screenshot({ path: info.outputPath("touch-orbit.png") });
    expect(after.equals(before)).toBe(false);
  }
});

test("builds and exports a conceptual model from a written idea", async ({ page }, info) => {
  test.skip(!local || info.project.name !== "desktop", "Uses the isolated provider on desktop.");
  test.setTimeout(150_000);
  const { plan, ...fixture } = architecturalFixtures.find(({ id }) => id === "conventional")!;
  const { section } = await openConstruction(page, {
    ...fixture, inputs: [], plan: {
      ...plan, references: [], roof: { ...plan.roof, visibleIn: undefined },
      levels: plan.levels.map((level) => ({ ...level, perimeter: level.perimeter.map((wall) => ({
        ...wall, visibleIn: undefined, openings: wall.openings?.map((opening) => ({ ...opening, visibleIn: undefined })),
      })) })),
    },
  });
  const pending = page.waitForEvent("download");
  await section.getByRole("button", { name: "Download editable model data" }).click();
  const model = JSON.parse(await readFile((await (await pending).path())!, "utf8")) as Geometry;
  expect(model.walls).toHaveLength(fixture.truth.walls);
  expect(model.walls.every(({ provenance }) => provenance === "proposed")).toBe(true);
  expect(model.sourceLinks ?? []).toEqual([]);
});

test("builds and edits a reusable construction program in the model viewer", async ({ page }, info) => {
  test.skip(!local || info.project.name !== "desktop", "Uses an isolated construction response.");
  test.setTimeout(150_000);
  const fixture = architecturalFixtures.find(({ id }) => id === "conventional")!;
  const sceneSettings = { lightingPreset: "golden-hour", preferredView: "human-eye", cameraComposition: { azimuthDeg: 28, eyeHeightMetres: 2.4 } } as const;
  const { section, viewer } = await openConstruction(page, {
    ...fixture, plan: { ...fixture.plan, sceneSettings, surfaceMaterials: { floor: "polished-concrete" }, components: [reflectingBasin], programs: {
      definitions: [{ key: "ribbon", label: "Canopy module", forms: [
        { key: "blade", form: { label: "Bent blade", kind: "sweep", role: "canopy", curve: "bezier",
          points: [[0, 0], [0.9, -0.4], [1.7, -0.7], [2.8, -0.6]], width: 0.7, height: 0.3,
          finish: { material: "frosted-glass" } } },
        { key: "shell", form: { label: "Twisted shell", kind: "loft", role: "shell", outline: [[0, 0], [2, 0], [2, 0.8], [0, 0.8]],
          profileStages: [{ elevation: 0 }, { elevation: 0.8, rotationDeg: 18, offset: [0.3, -0.2], scaleX: 0.75 }],
          finish: { material: "polished-concrete" } } },
      ] }],
      instances: [{ key: "entry", definition: "ribbon", at: [1, -1], level: 0, offset: 2.4, linear: { count: 2, step: [3.3, 0] } }],
    } },
  });
  const first = "prog.entry.blade";
  const second = "prog.entry-2.blade";
  const downloadModel = async (): Promise<Geometry> => {
    const pending = page.waitForEvent("download");
    await section.getByRole("button", { name: "Download editable model data" }).click();
    return JSON.parse(await readFile((await (await pending).path())!, "utf8")) as Geometry;
  };
  const before = await downloadModel();
  expect(before.sceneSettings).toEqual(sceneSettings);
  expect(before.surfaceMaterials).toEqual({ floor: "polished-concrete" });
  await expect(viewer.getByLabel("View", { exact: true })).toHaveValue("human-eye");
  const initialDrawing = page.waitForEvent("download");
  await viewer.getByRole("button", { name: "Download preview PNG", exact: true }).click();
  await (await initialDrawing).saveAs(info.outputPath("first-turn-golden-hour.png"));
  const loft = before.forms?.find(({ id }) => id === "prog.entry.shell");
  expect(loft?.kind === "loft" && loft.profiles.map(({ elevation }) => elevation)).toEqual([0, 0.8]);
  expect(before.forms?.find(({ id }) => id === first)).toMatchObject({ width: 0.7 });
  expect(before.forms?.find(({ id }) => id === second)).toMatchObject({ width: 0.7 });
  await page.getByRole("listbox", { name: "Limit the change to" }).selectOption(first);
  await page.route("**/api/vision/edit", (route) => {
    expect(route.request().postDataJSON().selection).toEqual([first]);
    return route.fulfill({ json: { ok: true, data: {
      operations: [{ kind: "set_form_parameter", formId: first, parameter: "width", value: 0.85 }],
      summary: "Widen the selected canopy blade.", unsupported: [],
    } } });
  });
  await page.getByLabel("Describe the change", { exact: true }).fill("Widen this canopy blade.");
  await page.getByRole("button", { name: "Preview the change", exact: true }).click();
  await page.getByRole("button", { name: "Apply the change", exact: true }).click();
  const after = await downloadModel();
  expect(after.forms?.find(({ id }) => id === first)).toMatchObject({ width: 0.85 });
  expect(after.forms?.find(({ id }) => id === second)).toEqual(before.forms?.find(({ id }) => id === second));
  expect(after.walls).toEqual(before.walls);
  expect(after.sceneSettings).toEqual(before.sceneSettings);
  expect(after.forms?.find(({ id }) => id === "prog.entry.shell")).toEqual(loft);
  const glbEvent = page.waitForEvent("download");
  await section.getByRole("button", { name: "Export 3D model (GLB)", exact: true }).click();
  const glb = await readFile((await (await glbEvent).path())!);
  expect(glb.subarray(0, 4).toString()).toBe("glTF");
  const asset = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12))) as {
    nodes: { extras?: { id?: string } }[]; images: { bufferView?: number }[]; extensionsUsed: string[];
    materials: { extras?: { surface?: string }; extensions?: { KHR_materials_transmission?: { transmissionFactor: number } } }[];
  };
  expect(asset.nodes.map((node) => node.extras?.id)).toEqual(expect.arrayContaining([first, second, "prog.entry.shell"]));
  expect(asset.images.some(({ bufferView }) => bufferView !== undefined)).toBe(true);
  expect(asset.extensionsUsed).toContain("KHR_texture_transform");
  for (const [surface, transmissionFactor] of [["frosted-glass", 0.65], ["water", 0.85]] as const) {
    expect(asset.materials.find((material) => material.extras?.surface === surface)?.extensions?.KHR_materials_transmission)
      .toEqual({ transmissionFactor });
  }
  await viewer.getByLabel("View", { exact: true }).selectOption("axonometric");
  const drawing = page.waitForEvent("download");
  await viewer.getByRole("button", { name: "Download preview PNG", exact: true }).click();
  const preview = await drawing;
  await preview.saveAs(info.outputPath("construction-program.png"));
  const stats = await sharp((await preview.path())!).stats();
  expect(stats.channels.slice(0, 3).some(({ stdev }) => stdev > 8)).toBe(true);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(viewer.getByLabel("View", { exact: true })).toHaveValue("human-eye");
  const reopened = await downloadModel();
  expect(reopened.sceneSettings).toEqual(sceneSettings);
  expect(reopened.forms?.find(({ id }) => id === first)).toMatchObject({ width: 0.85 });
});

test("picks a façade in the viewer and applies a scoped chat edit", async ({ page }, info) => {
  test.skip(!local, "Uses the isolated provider and project store.");
  test.setTimeout(150_000);
  const fixture = architecturalFixtures.find(({ id }) => id === "conventional")!;
  const { section, viewer } = await openConstruction(page, fixture);
  await viewer.getByLabel("View", { exact: true }).selectOption("front");
  const scope = page.getByRole("listbox", { name: "Limit the change to" });
  const canvas = viewer.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const { width, height } = (await canvas.boundingBox())!;
  const wallId = "level-1-wall-1";
  for (const [x, y] of [[0.35, 0.58], [0.44, 0.6], [0.57, 0.55]]) {
    const position = { x: Math.round(width * x), y: Math.round(height * y) };
    if (info.project.name === "mobile") await canvas.tap({ position });
    else await canvas.click({ position });
    if (await scope.locator("option:checked").first().getAttribute("value", { timeout: 500 }).catch(() => null) === wallId) break;
  }
  await expect(scope).toHaveValues([wallId]);
  await page.route("**/api/vision/edit", (route) => {
    const request = route.request().postDataJSON();
    expect(request.selection).toEqual([wallId]);
    expect(request.point).toEqual({ elementId: wallId, coordinates: [expect.any(Number), expect.any(Number), expect.any(Number)] });
    return route.fulfill({ json: { ok: true, data: {
      operations: [{ kind: "set_element_material", elementId: wallId, material: "sandstone" }],
      summary: "Clad the selected wall in sandstone.", unsupported: [],
    } } });
  });
  const preview = page.getByRole("button", { name: "Preview the change", exact: true });
  const apply = page.getByRole("button", { name: "Apply the change", exact: true });
  await page.getByLabel("Describe the change", { exact: true }).fill("Clad this wall in sandstone.");
  await preview.click();
  await expect(apply).toBeEnabled();
  await page.getByRole("button", { name: "Discard", exact: true }).click();
  await expect(apply).toHaveCount(0);
  await preview.click();
  await apply.click();
  const downloadModel = async (): Promise<Geometry> => {
    const pending = page.waitForEvent("download");
    await section.getByRole("button", { name: "Download editable model data" }).click();
    return JSON.parse(await readFile((await (await pending).path())!, "utf8")) as Geometry;
  };
  const edited = await downloadModel();
  expect(edited.elementMaterials).toEqual([{ elementId: wallId, material: "sandstone", color: "#d2a979" }]);
  await section.getByRole("button", { name: "Undo", exact: true }).click();
  const undone = await downloadModel();
  expect(undone.elementMaterials ?? []).toEqual([]);
  expect(undone.walls).toEqual(edited.walls);
  expect(undone.openings).toEqual(edited.openings);
  await section.getByRole("button", { name: "Redo", exact: true }).click();
  expect((await downloadModel()).elementMaterials).toEqual(edited.elementMaterials);
});

test("renders and exports a path-traced freeform building", async ({ page }, info) => {
  test.skip(!local || info.project.name !== "desktop" || process.env.E2E_RENDER_STILL !== "1",
    "Run explicitly on a WebGPU-capable browser host.");
  const samples = process.env.E2E_RENDER_SAMPLES === "32" ? 32 : 16;
  const fixture = architecturalFixtures.find(({ id }) => id === (process.env.E2E_RENDER_FIXTURE ?? "freeform"));
  if (!fixture) throw new Error("Choose an available synthetic architecture fixture for the still.");
  const stillFixture = fixture.id === "freeform" ? { ...fixture, plan: {
    ...fixture.plan,
    components: [reflectingBasin],
    forms: fixture.plan.forms?.map((form): typeof form => form.label === "Entry ribbon"
      ? { ...form, finish: { material: "frosted-glass" } }
      : form),
  } } : fixture;
  test.setTimeout(samples === 32 ? 450_000 : 240_000);
  const diagnostics: string[] = [];
  page.on("pageerror", (error) => diagnostics.push(error.message.slice(0, 1000)));
  page.on("console", (message) => {
    if (["warning", "error"].includes(message.type()) && /webgpu|adapter|dawn|shader|render pipeline/i.test(message.text())) {
      diagnostics.push(message.text().slice(0, 1000));
    }
  });
  const { section, viewer } = await openConstruction(page, stillFixture).catch(async (error) => {
    await info.attach("Viewport startup diagnostics", { body: diagnostics.join("\n"), contentType: "text/plain" });
    throw error;
  });
  if (stillFixture !== fixture) {
    const pending = page.waitForEvent("download");
    await section.getByRole("button", { name: "Download editable model data" }).click();
    const model = JSON.parse(await readFile((await (await pending).path())!, "utf8")) as Geometry;
    const ribbon = model.forms?.find(({ label }) => label === "Entry ribbon");
    expect(model.elementMaterials).toEqual(expect.arrayContaining([
      expect.objectContaining({ elementId: ribbon?.id, material: "frosted-glass" }),
    ]));
    expect(model.forms).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: "Reflecting basin", component: expect.objectContaining({ shape: "water-basin" }) }),
    ]));
  }
  if (hardwareChrome) {
    const hardware = await page.evaluate(async () => {
      const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{
        info?: { isFallbackAdapter?: boolean; vendor?: string; architecture?: string; device?: string; description?: string };
      } | null> } }).gpu;
      const adapter = await gpu?.requestAdapter();
      return adapter?.info ? { backend: "WebGPU", fallback: adapter.info.isFallbackAdapter, vendor: adapter.info.vendor,
        architecture: adapter.info.architecture, device: adapter.info.device, description: adapter.info.description } : null;
    });
    await info.attach("WebGPU hardware adapter", { body: JSON.stringify(hardware), contentType: "application/json" });
    await writeFile(info.outputPath("adapter.json"), JSON.stringify(hardware, null, 2));
    expect(hardware?.fallback).toBe(false);
  }
  await viewer.getByLabel("View", { exact: true }).selectOption("axonometric");
  await viewer.getByLabel("Show roof or ceiling", { exact: true }).check();
  await viewer.getByLabel("Still render quality", { exact: true }).selectOption(String(samples));
  await viewer.getByText("Advanced render settings", { exact: true }).click();
  const hdr = Buffer.alloc(64 * 32 * 4);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    const offset = 4 * (y * 64 + x);
    const bright = Math.hypot(x - 20, y - 9) < 3;
    hdr.set(y > 14 ? [60, 55, 52, 128] : bright ? [255, 230, 175, 134] : [125, 156, 188, 129], offset);
  }
  await viewer.getByLabel("HDR environment (.hdr)", { exact: true }).setInputFiles({
    name: "synthetic-studio-sky.hdr", mimeType: "image/vnd.radiance",
    buffer: Buffer.concat([Buffer.from("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 32 +X 64\n"), hdr]),
  });
  await viewer.getByLabel("Reduce grain after rendering", { exact: true }).check();
  const render = viewer.getByRole("button", { name: "Render still", exact: true });
  await render.click();
  await viewer.getByRole("region", { name: "Still render" }).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(viewer.getByText("Still render cancelled.", { exact: true })).toBeVisible();
  const started = Date.now();
  await render.click();
  const image = viewer.getByRole("img", { name: "Path-traced architectural still render" });
  const error = viewer.getByRole("region", { name: "Still render" }).getByRole("alert");
  try {
    await expect(image.or(error).first()).toBeVisible({ timeout: samples === 32 ? 320_000 : 140_000 });
    expect(await error.allTextContents()).toEqual([]);
  } finally {
    await info.attach("WebGPU diagnostics", { body: diagnostics.join("\n"), contentType: "text/plain" });
  }
  const milliseconds = Date.now() - started;
  const pending = page.waitForEvent("download");
  await viewer.getByRole("button", { name: "Download PNG", exact: true }).click();
  const png = await pending;
  const result = info.outputPath(`${fixture.id}-path-traced.png`);
  await png.saveAs(result);
  const metadata = await sharp(result).metadata();
  const settings = JSON.stringify({
    width: metadata.width, height: metadata.height, samples, milliseconds,
    environment: "synthetic-studio-sky.hdr", denoising: true,
  }, null, 2);
  await info.attach("Verified still settings", { body: settings, contentType: "application/json" });
  await writeFile(info.outputPath("render.json"), settings);
  expect(metadata.format).toBe("png");
  expect(samples === 16 ? [1280] : [1280, 1920]).toContain(metadata.width);
  await expect(viewer.getByText(new RegExp(`${samples} samples.*Grain reduced`))).toBeVisible();
  const { channels } = await sharp(result).stats();
  expect(channels.slice(0, 3).some((channel) => channel.stdev > 8)).toBe(true);
  await viewer.getByRole("button", { name: "Save to session", exact: true }).click();
  await expect(viewer.getByRole("button", { name: "Saved to session", exact: true })).toBeVisible({ timeout: 25_000 });
});
