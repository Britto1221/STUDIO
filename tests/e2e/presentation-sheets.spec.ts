import { expect, test } from "./local-test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SheetBoard } from "../../src/features/vision/sheets/board";
import { sheetPrintDocument } from "../../src/features/vision/sheets/print";
import { boardCss } from "../../src/features/vision/sheets/board";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";
import { compileConstruction } from "../../src/lib/vision/construction";
import { benchmarks } from "../fixtures/architecture/benchmarks";

const paperDimensions = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297] } as const;
const samplePlan = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="120" viewBox="0 0 180 120"><path d="M20 20H160V100H20ZM90 20V100M20 60H56M122 60H160" fill="none" stroke="#252827" stroke-width="2"/></svg>')}`;

test("exports a jury sheet from a live evaluation model", async ({ page }, info) => {
  const artifactPath = process.env.E2E_EVAL_MODEL_PATH;
  test.skip(!artifactPath || process.env.E2E_LIVE === "1" || info.project.name !== "desktop",
    "Requires a saved live evaluation payload and the isolated desktop browser.");
  test.setTimeout(120_000);
  const payload = JSON.parse(await readFile(artifactPath!, "utf8"));
  const title = payload.source?.constructionPlan?.title;
  expect(title).toBeTruthy();
  const credentials = { email: process.env.E2E_TEST_EMAIL!, password: process.env.E2E_TEST_PASSWORD! };
  const database = createClient(`http://127.0.0.1:${process.env.E2E_MOCK_PORT}`, "mock-publishable-key-for-local-tests",
    { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await database.auth.signInWithPassword(credentials)).error).toBeNull();
  const id = randomUUID();
  expect((await database.from("artifacts").insert({ id, kind: "3d_model", title, payload })).error).toBeNull();

  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(credentials.email);
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await page.goto(`/app/creations/${id}/sheet`);
  await expect(page.getByLabel("Sheet type")).toHaveValue("competition_sheet");
  await expect(page.getByRole("img", { name: "Exterior view generated from the current model" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("img", { name: "Section through the centre of the current model" })).toBeVisible();
  for (const format of ["PNG", "PDF"] as const) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: `Download ${format}`, exact: true }).click();
    const bytes = await readFile((await (await download).path())!);
    if (format === "PNG") expect((await sharp(bytes).metadata()).format).toBe("png");
    else {
      const pdf = bytes.toString("latin1");
      expect(pdf).toMatch(/^%PDF-/);
      expect(pdf).toMatch(/\/Count\s*1\b/);
    }
    await writeFile(info.outputPath(`live-model-jury.${format.toLowerCase()}`), bytes);
  }
});

test("saves an editable model-linked jury sheet and inherits its draft for a new revision", async ({ page }) => {
  test.skip(process.env.E2E_LIVE === "1", "Uses the isolated database and an authored editable model.");
  test.setTimeout(120_000);
  const credentials = { email: process.env.E2E_TEST_EMAIL!, password: process.env.E2E_TEST_PASSWORD! };
  const database = createClient(`http://127.0.0.1:${process.env.E2E_MOCK_PORT}`, "mock-publishable-key-for-local-tests",
    { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await database.auth.signInWithPassword(credentials)).error).toBeNull();
  const fixture = benchmarks[0];
  const { geometry } = compileConstruction(fixture.plan, fixture.sources);
  expect(geometry).toBeTruthy();
  const first = randomUUID(), next = randomUUID();
  expect((await database.from("artifacts").insert([
    { id: first, kind: "3d_model", title: "Courtyard gallery", payload: { geometry } },
    { id: next, parent_id: first, version: 2, kind: "3d_model", title: "Courtyard gallery", payload: { geometry } },
  ])).error).toBeNull();
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(credentials.email);
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await page.goto(`/app/creations/${first}/sheet`);
  await expect(page.getByLabel("Sheet type")).toHaveValue("competition_sheet");
  await page.getByLabel("Project title", { exact: true }).fill("Courtyard gallery jury");
  await page.getByLabel("Edit section").selectOption("concept");
  await page.getByLabel("Concept statement", { exact: true }).fill("A gallery opens around the central court.");
  await page.getByRole("button", { name: "Save sheet draft" }).click();
  await expect(page.getByText("Sheet draft saved.")).toBeVisible();
  await page.reload();
  await page.getByLabel("Edit section").selectOption("concept");
  await expect(page.getByLabel("Concept statement", { exact: true })).toHaveValue("A gallery opens around the central court.");
  await page.goto(`/app/creations/${next}/sheet`);
  await expect(page.getByText("Model revision 2")).toBeVisible();
  await expect(page.getByLabel("Project title", { exact: true })).toHaveValue("Courtyard gallery jury");
  await expect(page.getByRole("img", { name: "Section through the centre of the current model" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Save sheet draft" }).click();
  await expect(page.getByText("Sheet draft saved.")).toBeVisible();
  const { data, error } = await database.from("artifacts").select("parent_id").eq("kind", "sheet").in("parent_id", [first, next]);
  expect(error).toBeNull();
  expect(data?.map(({ parent_id }) => parent_id).sort()).toEqual([first, next].sort());
});

test("exports two named floor plans and the roof-off view with the incomplete-design label", async ({ page }, info) => {
  test.skip(process.env.E2E_LIVE === "1" || info.project.name !== "desktop", "Uses an authored model in the isolated desktop browser.");
  test.setTimeout(150_000);
  const credentials = { email: process.env.E2E_TEST_EMAIL!, password: process.env.E2E_TEST_PASSWORD! };
  const database = createClient(`http://127.0.0.1:${process.env.E2E_MOCK_PORT}`, "mock-publishable-key-for-local-tests",
    { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await database.auth.signInWithPassword(credentials)).error).toBeNull();
  const fixture = benchmarks[0];
  const levels = fixture.plan.levels.map((level, index) => ({
    ...level, voids: [],
    perimeter: level.perimeter.map((edge) => ({ ...edge, openings: edge.openings?.map((opening) =>
      opening.kind === "door" && opening.assembly !== "open" ? { ...opening, swing: { hinge: "start" as const, side: "left" as const } } : opening) })),
    rooms: [{ spaceId: `studio-${index}`, label: index ? "Upper reading room" : "Ground-floor studio",
      outline: level.perimeter.map(({ at }) => at) }],
  }));
  const { geometry, issues } = compileConstruction({ ...fixture.plan, levels, stairs: [],
    siteAreas: [{ spaceId: "garden", label: "Reading garden", outline: [[13, 2], [16, 2], [16, 6], [13, 6]] }] }, fixture.sources);
  expect(geometry, issues.join(" | ")).toBeTruthy();
  const id = randomUUID();
  expect((await database.from("artifacts").insert({ id, kind: "3d_model", title: "Studio drawing check",
    payload: { geometry, architecturalStatus: "incomplete_draft" } })).error).toBeNull();
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(credentials.email);
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await page.goto(`/app/creations/${id}/sheet`);
  const sheet = page.getByRole("article", { name: "Sheet preview" });
  await expect(sheet.getByText("Incomplete design draft", { exact: true })).toBeVisible();
  await expect(sheet.getByRole("img", { name: "Ground-floor plan with named spaces and a metre scale" })).toBeVisible({ timeout: 60_000 });
  await expect(sheet.getByRole("img", { name: "Upper floor plan with named spaces and a metre scale" })).toBeVisible();
  await expect(sheet.getByRole("img", { name: "Axonometric model view with roof hidden" })).toBeVisible();
  for (const format of ["PNG", "JPEG", "PDF"] as const) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: `Download ${format}`, exact: true }).click();
    const bytes = await readFile((await (await download).path())!);
    if (format !== "PDF") expect(await sharp(bytes).metadata()).toMatchObject({ format: format.toLowerCase(), width: 2480, height: 1753 });
    else expect(bytes.toString("latin1")).toMatch(/\/Count\s*1\b/);
    await writeFile(info.outputPath(`named-plan-draft.${format.toLowerCase()}`), bytes);
  }
  await page.getByLabel("Paper size").selectOption("A1");
  await sheet.screenshot({ path: info.outputPath("a1-board-preview.png") });
  for (const format of ["PNG", "PDF"] as const) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: `Download ${format}`, exact: true }).click();
    const bytes = await readFile((await (await download).path())!);
    if (format === "PNG") expect(await sharp(bytes).metadata()).toMatchObject({ format: "png", width: 4966, height: 3507 });
    else {
      const pdf = bytes.toString("latin1");
      expect(pdf).toMatch(/\/Count\s*1\b/);
      const size = pdf.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
      expect(Number(size?.[1]) * 25.4 / 72).toBeCloseTo(841, 1);
      expect(Number(size?.[2]) * 25.4 / 72).toBeCloseTo(594, 1);
    }
    await writeFile(info.outputPath(`named-plans-a1.${format.toLowerCase()}`), bytes);
  }
  await page.getByLabel("Paper size").selectOption("A3");
  await page.getByText("Drawing set options", { exact: true }).click();
  await page.getByLabel("Drawing scale", { exact: true }).selectOption("20");
  await page.getByRole("button", { name: "Download drawing set PDF", exact: true }).click();
  await expect(page.getByText(/exceeds the page at 1:20/)).toBeVisible();
  await page.getByLabel("Drawing scale", { exact: true }).selectOption("100");
  await page.getByLabel("Section A-A position", { exact: true }).selectOption("0.75");
  const drawingDownload = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: "Download drawing set PDF", exact: true }).click();
  const drawing = await drawingDownload;
  expect(drawing.suggestedFilename()).toBe("Studio drawing check-drawing-set.pdf");
  const drawingBytes = await readFile((await drawing.path())!);
  const technicalPdf = drawingBytes.toString("latin1");
  // Technical mode now includes the exterior perspective, façade study and exploded storeys.
  expect(Number(/\/Type\s*\/Pages\b[\s\S]*?\/Count\s*(\d+)/.exec(technicalPdf)?.[1])).toBe(14);
  expect(technicalPdf).not.toMatch(/\/Subtype\s*\/Image\b/);
  await writeFile(info.outputPath("model-drawing-set.pdf"), drawingBytes);
  await page.getByLabel("Drawing style", { exact: true }).selectOption("colour");
  await page.getByLabel("Drawing scale", { exact: true }).selectOption("");
  const colouredDownload = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: "Download drawing set PDF", exact: true }).click();
  const coloured = await readFile((await (await colouredDownload).path())!);
  expect(coloured.toString("latin1")).toMatch(/\/Subtype\s*\/Image\b/);
  await writeFile(info.outputPath("model-drawing-set-colour.pdf"), coloured);
  await page.getByLabel("Drawing style", { exact: true }).selectOption("material");
  await page.getByLabel("Known north angle", { exact: true }).fill("35");
  await page.getByLabel("Include sectional perspectives").check();
  await page.getByLabel("Include exploded axonometric").check();
  const materialDownload = page.waitForEvent("download", { timeout: 60_000 });
  await page.getByRole("button", { name: "Download drawing set PDF", exact: true }).click();
  const material = await readFile((await (await materialDownload).path())!);
  expect(material.toString("latin1")).toMatch(/\/Count\s*16\b/);
  await writeFile(info.outputPath("model-drawing-set-material.pdf"), material);
});

test("creates a sheet in Vision and downloads its PNG and PDF", async ({ page }, testInfo) => {
  test.skip(process.env.E2E_LIVE === "1" || testInfo.project.name !== "desktop", "Local synthetic account and desktop only.");
  test.setTimeout(120_000);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await page.goto("/app/vision");
  await page.getByLabel("Session name").fill(`Sheet export ${randomUUID().slice(0, 8)}`);
  await page.getByRole("button", { name: "Start session", exact: true }).click();
  await page.getByLabel("What do you want?").fill("Create an A4 landscape competition presentation sheet.");
  await page.locator("summary").filter({ hasText: "Presentation sheet" }).click();
  await page.getByLabel("Project title", { exact: true }).fill("Reading room jury");
  await page.getByLabel("Edit section").selectOption("concept");
  await page.getByLabel("Concept statement", { exact: true }).fill("A reading room around a courtyard.");
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await page.locator("summary").filter({ hasText: "Presentation sheet" }).click();
  await expect(page.getByLabel("Project title", { exact: true })).toHaveValue("Reading room jury");
  await page.getByLabel("Edit section").selectOption("concept");
  await expect(page.getByLabel("Concept statement", { exact: true })).toHaveValue("A reading room around a courtyard.");
  await page.getByLabel("Edit section").selectOption("plans");
  const redPlan = await sharp({ create: { width: 180, height: 120, channels: 3, background: "#f00000" } }).png().toBuffer();
  await page.getByLabel("Add image").setInputFiles({ name: "plan.png", mimeType: "image/png", buffer: redPlan });
  await expect(page.getByRole("img", { name: "plan.png" })).toBeVisible();
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await page.locator("summary").filter({ hasText: "Presentation sheet" }).click();
  await expect(page.getByRole("img", { name: "plan.png" })).toBeVisible({ timeout: 20_000 });
  const pngDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PNG" }).click();
  const png = await readFile((await (await pngDownload).path())!);
  const image = sharp(png);
  expect(await image.metadata()).toMatchObject({ format: "png", width: 1753, height: 1240 });
  expect((await image.stats()).channels[0].max).toBeGreaterThan(200);
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  const pdf = (await readFile((await (await pdfDownload).path())!)).toString("latin1");
  expect(pdf).toMatch(/^%PDF-/);
  expect(pdf).toMatch(/\/Subtype\s*\/Image\b/);
  const box = pdf.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
  expect(Math.abs(Number(box?.[1]) * 25.4 / 72 - 297)).toBeLessThan(0.1);
  expect(Math.abs(Number(box?.[2]) * 25.4 / 72 - 210)).toBeLessThan(0.1);
});

test("rasterises the sheet, including an uploaded image, to a high-resolution PNG", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The exported file is independent of viewport size.");
  const markup = renderToStaticMarkup(createElement(SheetBoard, {
    title: "Library", kind: "competition_sheet", size: "A4", orientation: "landscape",
    sections: [{ id: "plans", image: { label: "Plan", src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="120"><rect width="180" height="120" fill="#f00000"/></svg>')}` } }],
  }));
  await page.setContent(`<div id="board">${markup}</div>`);
  const source = readFileSync("src/features/vision/sheets/image-export.ts", "utf8")
    .replace(/^import .*;\r?\n/gm, "").replace("export async function", "async function");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  await page.addScriptTag({ path: require.resolve("html2canvas/dist/html2canvas.min.js") });
  await page.addScriptTag({ content: `const boardCss = ${JSON.stringify(boardCss)}; const sheetDimensions = () => ({width: 297, height: 210}); ${compiled}; window.exportBoard = sheetImage;` });
  const result = await page.evaluate(async () => {
    const exportBoard = (window as unknown as { exportBoard: (board: HTMLElement, size: string, orientation: string, dpi?: number) => Promise<Blob> }).exportBoard;
    const blob = await exportBoard(document.getElementById("board")!, "A4", "landscape");
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let red = 0, left = canvas.width, right = 0, top = canvas.height, bottom = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index] <= 200 || pixels[index + 1] >= 50 || pixels[index + 2] >= 50) continue;
      const x = index / 4 % canvas.width, y = Math.floor(index / 4 / canvas.width);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      red++;
    }
    const dimensions = [];
    for (const dpi of [200, 300]) {
      const high = await createImageBitmap(await exportBoard(document.getElementById("board")!, "A4", "landscape", dpi));
      dimensions.push([high.width, high.height]);
      high.close();
    }
    bitmap.close();
    return { width: bitmap.width || canvas.width, height: bitmap.height || canvas.height, type: blob.type, red, dimensions,
      imageAspect: (right - left + 1) / (bottom - top + 1) };
  });
  expect(result).toMatchObject({ width: 1753, height: 1240, type: "image/png" });
  expect(result.red).toBeGreaterThan(1000);
  expect(result.imageAspect).toBeCloseTo(180 / 120, 1);
  for (const [index, dpi] of [200, 300].entries()) {
    expect(Math.abs(result.dimensions[index][0] - 297 / 25.4 * dpi)).toBeLessThan(2);
    expect(Math.abs(result.dimensions[index][1] - 210 / 25.4 * dpi)).toBeLessThan(2);
  }
});

test("exports a single page for every specified physical sheet size and orientation", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The print document is independent of the screen viewport.");
  const title = "Canal Archive & Reading Room";
  const sizes = Object.entries(paperDimensions) as [keyof typeof paperDimensions, readonly [number, number]][];
  for (const [size, [short, long]] of sizes) {
    for (const orientation of ["portrait", "landscape"] as const) {
      const [width, height] = orientation === "portrait" ? [short, long] : [long, short];
      const markup = renderToStaticMarkup(createElement(SheetBoard, {
        title, kind: "competition_sheet", size, orientation,
        sections: [
          { id: "concept", text: "Retain the front entrance and brick facade." },
          { id: "plans", image: { label: "Courtyard floor plan", src: samplePlan } },
          { id: "annotations", text: "Confirmed roof height — 4.2 m" },
        ],
      }));
      await page.setContent(sheetPrintDocument(markup, title, size, orientation));
      await expect(page.getByText("Confirmed roof height — 4.2 m")).toBeVisible();
      expect(await page.getByRole("img", { name: "Courtyard floor plan" }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(180);
      const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1");
      const box = pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
      expect(box, `${size} ${orientation} PDF page box`).not.toBeNull();
      expect(pdf.match(/\/Count (\d+)/)?.[1], `${size} ${orientation} page count`).toBe("1");
      // Chromium's PDF writer rounds the physical page dimensions to a fraction of a millimetre.
      expect(Math.abs(Number(box?.[1]) * 25.4 / 72 - width)).toBeLessThan(0.35);
      expect(Math.abs(Number(box?.[2]) * 25.4 / 72 - height)).toBeLessThan(0.35);
      expect(pdf).toMatch(/\/Type\s*\/Font\b/);
    }
  }
});
