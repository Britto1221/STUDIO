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
  console.log(id, JSON.stringify(stats));
}
await writeFile(path.join(out, "report.json"), JSON.stringify(report, null, 2));
await browser.close();
