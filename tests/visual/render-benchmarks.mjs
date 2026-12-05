// Renders every architectural benchmark through Studio's own scene builder in local Chromium.
// Usage: node tests/visual/render-benchmarks.mjs [outDir] [benchmarkId...]
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build } from "vite";
import { chromium } from "playwright";

const root = path.resolve(fileURLToPath(import.meta.url), "../../..");
const out = path.resolve(process.argv[2] ?? path.join(root, "docs/acceptance/benchmarks"));
const only = process.argv.slice(3);
const bundleDir = path.join(root, "tests/visual/.bundle");
await build({
  configFile: false, root, logLevel: "warn",
  resolve: { alias: { "@": path.join(root, "src") } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: { outDir: bundleDir, emptyOutDir: true, minify: false, sourcemap: false,
    lib: { entry: path.join(root, "tests/visual/render-entry.ts"), formats: ["iife"], name: "StudioRender", fileName: () => "render.js" } },
});
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("pageerror", (error) => console.error("page error:", error.message));
await page.route("**/*", (route) => route.request().url().startsWith("http://studio.local/") ? route.continue() : route.abort());
await page.route("http://studio.local/", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><body></body>" }));
await page.goto("http://studio.local/");
await page.addScriptTag({ path: path.join(bundleDir, "render.js") });
const ids = only.length ? only : await page.evaluate(() => window.studioBenchmarks);
const report = [];
for (const id of ids) {
  const views = ["perspective", "aerial", "front", "rear", "left", "top"];
  const result = await page.evaluate(([id, views]) => window.studioSheet(id, views, [640, 440]), [id, views]);
  const { image, ...stats } = result;
  await writeFile(path.join(out, `${id}.jpg`), Buffer.from(image.split(",")[1], "base64"));
  report.push({ id, ...stats });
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
  console.log(id, JSON.stringify(stats));
}
await writeFile(path.join(out, "report.json"), JSON.stringify(report, null, 2));
await browser.close();
