// Renders every architectural benchmark through Studio's own scene builder in local Chromium.
// Usage: node tests/visual/render-benchmarks.mjs [outDir] [benchmarkId...]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "vite";
import { chromium } from "playwright";

const root = path.resolve(fileURLToPath(import.meta.url), "../../..");
const out = path.resolve(process.argv[2] ?? path.join(root, "docs/acceptance/benchmarks"));
const only = process.argv.slice(3);
const bundleDir = path.join(root, "tests/visual/.bundle", String(process.pid));
await build({
  configFile: false, root, logLevel: "warn",
  resolve: { alias: { "@": path.join(root, "src") } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: { outDir: bundleDir, emptyOutDir: true, minify: false, sourcemap: false,
    lib: { entry: path.join(root, "tests/visual/render-entry.ts"), formats: ["iife"], name: "StudioRender", fileName: () => "render.js" } },
});
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  ...(process.env.STUDIO_CHROMIUM_EXECUTABLE ? { executablePath: process.env.STUDIO_CHROMIUM_EXECUTABLE } : {}),
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage();
page.on("pageerror", (error) => console.error("page error:", error.message));
await page.route("**/*", (route) => route.request().url().startsWith("http://studio.local/") ? route.continue() : route.abort());
await page.route("http://studio.local/", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
// The bundled material library and environments, read from public/ (the same files the app serves); nothing else.
await page.route(/^http:\/\/studio\.local\/(materials|environments|studio-assets)\/[a-z0-9_/-]+\.(jpg|hdr|glb)$/, async (route) => {
  const file = path.join(root, "public", new URL(route.request().url()).pathname);
  if (!file.startsWith(path.join(root, "public"))) return route.abort();
  try { await route.fulfill({ body: await readFile(file), contentType: file.endsWith(".jpg") ? "image/jpeg" : "application/octet-stream" }); }
  catch { await route.fulfill({ status: 404, body: "" }); }
});
await page.goto("http://studio.local/");
await page.addScriptTag({ path: path.join(bundleDir, "render.js") });
const ids = only.length ? only : await page.evaluate(() => window.studioBenchmarks);
if (process.env.COVERAGE === "1") {
  const entries = await page.evaluate(() => window.studioKnowledgeCoverage());
  await writeFile(path.join(out, "knowledge-execution-register.json"), JSON.stringify(entries, null, 2) + "\n");
  console.log(entries.length, "architectural knowledge records");
  await browser.close();
  process.exit(0);
}
if (process.env.EDITABLE === "1") {
  for (const id of ids) {
    const { model, svg, operations, evolution } = await page.evaluate((id) => window.studioEditableEvidence(id), id);
    await writeFile(path.join(out, `${id}.model.json`), JSON.stringify(model, null, 2) + "\n");
    await writeFile(path.join(out, `${id}.perspective.svg`), svg);
    if (operations) await writeFile(path.join(out, `${id}.operations.json`), JSON.stringify(operations, null, 2) + "\n");
    if (evolution) await writeFile(path.join(out, `${id}.evolution.svg`), evolution);
    console.log(id, "editable geometry and vector sketch");
  }
  await browser.close();
  process.exit(0);
}
if (process.env.EXTERIOR === "1") {
  const report = [];
  const views = [
    { file: "perspective", kind: "perspective" },
    { file: "street-level", kind: "eye" },
    { file: "aerial", kind: "aerial" },
    { file: "detail", kind: "detail" },
    { file: "mobile-preview", kind: "perspective", mobile: true },
  ];
  for (const id of ids) {
    if (process.env.EXTERIOR_EVIDENCE === "1") {
      const { model, svg, operations, evolution } = await page.evaluate((key) => window.studioEditableEvidence(key), id);
      await writeFile(path.join(out, `${id}.model.json`), JSON.stringify(model, null, 2) + "\n");
      await writeFile(path.join(out, `${id}.perspective.svg`), svg);
      if (operations) await writeFile(path.join(out, `${id}.operations.json`), JSON.stringify(operations, null, 2) + "\n");
      if (evolution) await writeFile(path.join(out, `${id}.evolution.svg`), evolution);
    }
    const inspection = await page.evaluate((id) => window.studioExteriorInspection(id), id);
    const pdf = await page.evaluate((id) => window.studioDrawings(id, false, true), id);
    await writeFile(path.join(out, `${id}.vector.pdf`), Buffer.from(pdf.split(",")[1], "base64"));
    const frames = [];
    if (process.env.EXTERIOR_VIEWS !== "0") for (const { file, kind, mobile } of views) {
      const { image, ...stats } = await page.evaluate(([id, kind, mobile]) => window.studioExteriorFrame(id, kind, mobile), [id, kind, mobile]);
      await writeFile(path.join(out, `${id}.${file}.jpg`), Buffer.from(image.split(",")[1], "base64"));
      frames.push({ kind: file, camera: kind, ...stats });
    }
    report.push({ id, inspection, frames });
    await writeFile(path.join(out, "report.json"), JSON.stringify(report, null, 2));
    console.log(id, "vector drawing set and", frames.length, "exterior views");
  }
  await browser.close();
  process.exit(0);
}
if (process.env.DEVELOPED === "1") {
  const report = [];
  for (const id of ids) {
    const architecture = await page.evaluate((id) => window.studioDevelopedAudit(id), id);
    const frames = [];
    for (const requestedKind of (process.env.DEVELOPED_VIEWS ?? "perspective,street-level,interior,aerial,detail,plan,section,final").split(",")) {
      const kind = requestedKind === "street-level" ? "eye" : requestedKind;
      const { image, ...stats } = await page.evaluate(([id, kind]) =>
        window.studioDevelopedFrame(id, kind), [id, kind]);
      await writeFile(path.join(out, `${id}.${requestedKind}.jpg`), Buffer.from(image.split(",")[1], "base64"));
      frames.push({ kind: requestedKind, camera: kind, ...stats });
      console.log(id, kind, JSON.stringify(stats));
    }
    report.push({ id, architecture, frames });
    await writeFile(path.join(out, "report.json"), JSON.stringify(report, null, 2));
  }
  await browser.close();
  process.exit(0);
}
if (process.env.DRAWINGS === "1") {
  for (const id of ids) {
    const image = await page.evaluate((id) => window.studioDrawings(id, true), id);
    await writeFile(path.join(out, `${id}.drawings.pdf`), Buffer.from(image.split(",")[1], "base64"));
    console.log(id, "furnished drawings");
  }
  await browser.close();
  process.exit(0);
}
if (process.env.HERO) {
  // Full-size presentation renders only: HERO=clay,realistic writes <id>.hero-<kind>-<presentation>.jpg.
  const presentations = process.env.HERO.split(",");
  const size = process.env.HERO_SIZE?.split("x").map(Number) ?? [2400, 1500];
  const mobile = process.env.HERO_PROFILE === "mobile";
  const report = [];
  for (const id of ids) for (const presentation of presentations) for (const kind of (process.env.HERO_KINDS ?? "perspective,eye,detail,entrance").split(",")) {
    const { image, ...stats } = await page.evaluate(([id, kind, presentation, width, height, mobile]) =>
      window.studioHero(id, kind, presentation, width, height, mobile), [id, kind, presentation, ...size, mobile]);
    await writeFile(path.join(out, `${id}.hero-${kind}-${presentation}.jpg`), Buffer.from(image.split(",")[1], "base64"));
    report.push({ id, kind, presentation, ...stats });
    console.log(id, kind, presentation, JSON.stringify(stats));
  }
  await writeFile(path.join(out, "hero-report.json"), JSON.stringify(report, null, 2));
  await browser.close();
  process.exit(0);
}
const report = [];
for (const id of ids) {
  if (process.env.GLB_ONLY === "1") {
    const { data, ...glb } = await page.evaluate((id) => window.studioGlb(id), id);
    await writeFile(path.join(out, `${id}.glb`), Buffer.from(data, "base64"));
    report.push({ id, glb });
    console.log(id, JSON.stringify(glb));
    continue;
  }
  const views = ["perspective", "aerial", "front", "rear", "left", "top"];
  const result = await page.evaluate(([id, views]) => window.studioSheet(id, views, [640, 440]), [id, views]);
  const { image, ...stats } = result;
  await writeFile(path.join(out, `${id}.jpg`), Buffer.from(image.split(",")[1], "base64"));
  if (process.env.DETAIL) {
    const levels = process.env.DETAIL.split(",").map(Number);
    for (const level of levels) {
      const { image: detail } = await page.evaluate(([id, level]) => window.studioDetailSheet(id, [640, 440], level), [id, level]);
      await writeFile(path.join(out, `${id}.detail${levels.length > 1 ? `-lod${level}` : ""}.jpg`), Buffer.from(detail.split(",")[1], "base64"));
    }
  }
  if (process.env.ACCEPT?.split(",").includes(id)) {
    const { image: elevations } = await page.evaluate((id) => window.studioDetailSheet(id, [640, 440], 4, "elevations"), id);
    await writeFile(path.join(out, `${id}.elevations.jpg`), Buffer.from(elevations.split(",")[1], "base64"));
    const { image: edit, notes } = await page.evaluate((id) => window.studioEditSheet(id, [640, 440]), id);
    await writeFile(path.join(out, `${id}.edit.jpg`), Buffer.from(edit.split(",")[1], "base64"));
    const { data, ...glb } = await page.evaluate((id) => window.studioGlb(id), id);
    await writeFile(path.join(out, `${id}.glb`), Buffer.from(data, "base64"));
    stats.edit = notes;
    stats.glb = glb;
  }
  report.push({ id, ...stats });
  console.log(id, JSON.stringify(stats));
}
await writeFile(path.join(out, "report.json"), JSON.stringify(report, null, 2));
await browser.close();
