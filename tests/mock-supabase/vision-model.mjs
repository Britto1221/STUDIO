// Manual acceptance, second half: opens an analysed Vision session on the stand-in, builds the model and captures
// every 3D view, a section, each quality tier and the Pascal preview. No AI call is made here.
//   node tests/mock-supabase/vision-model.mjs <session-id> <out-dir> [desktop|mobile]
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, devices } from "@playwright/test";

import { mockApp as base, requireMockApp } from "./isolated-app.mjs";
await requireMockApp();
const [sessionId, out = "model-out", layout = "desktop"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const log = [];
const note = (...parts) => { const line = parts.join(" "); log.push(line); console.log(line); };

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext(layout === "mobile" ? { ...devices["iPhone 14"], viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => note("pageerror:", e.message));
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") note(`console.${m.type()}:`, m.text().slice(0, 240)); });

await page.goto(base + "/login");
await page.getByLabel("Email", { exact: true }).fill("studio@example.test");
await page.getByLabel("Password", { exact: true }).fill("studio-k-test-pass");
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.waitForURL(/\/app\/?$/);
await page.goto(`${base}/app/vision/${sessionId}`);
await page.getByRole("heading", { name: "The model" }).waitFor({ timeout: 60000 });

const build = page.getByRole("button", { name: "Build the model" }).first();
if (await build.count()) { await build.click(); note("built the model"); }
const studio = page.getByRole("region", { name: "3D reference" });
await studio.waitFor({ timeout: 60000 }).catch(() => note("no 3D studio"));
await page.waitForTimeout(2500);
const canvas = studio.locator("canvas").first();
const shotCanvas = async (name) => {
  await page.waitForTimeout(1200);
  await canvas.screenshot({ path: `${out}/${layout}-${name}.png` }).catch((e) => note("capture failed", name, e.message.slice(0, 120)));
};
note("model text:", (await page.locator("section[aria-labelledby=step-model]").innerText()).slice(0, 600).replace(/\n+/g, " | "));
note("quality:", await page.getByLabel("Render quality").inputValue().catch(() => "n/a"),
  await page.getByLabel("Render quality").locator("option").first().textContent().catch(() => ""));

const views = await page.getByLabel("View", { exact: true }).locator("option").evaluateAll((options) => options.map((o) => o.value));
note("views:", views.join(","));
for (const view of views) {
  await page.getByLabel("View", { exact: true }).selectOption(view);
  await shotCanvas(`view-${view}`);
}
await page.getByLabel("View", { exact: true }).selectOption("axonometric");
await page.getByText("Camera and section controls", { exact: true }).click();
await page.getByLabel("Section cut").check();
await shotCanvas("section-z");
await page.getByLabel("Cut direction").selectOption("x");
await shotCanvas("section-x");
await page.getByLabel("Section cut").uncheck();
for (const tier of ["low", "high"]) {
  await page.getByLabel("Render quality").selectOption(tier);
  await shotCanvas(`quality-${tier}`);
}
await page.getByLabel("Render quality").selectOption("auto");

await page.getByRole("tab", { name: "Pascal preview" }).click();
await page.waitForTimeout(6000);
await page.screenshot({ path: `${out}/${layout}-pascal.png`, fullPage: false });
const pascalCanvas = page.locator("section[aria-labelledby=step-model] canvas").first();
await pascalCanvas.screenshot({ path: `${out}/${layout}-pascal-canvas.png` }).catch((e) => note("pascal capture failed", e.message.slice(0, 120)));
note("pascal notices:", JSON.stringify(await page.locator("section[aria-labelledby=step-model] [role=status], section[aria-labelledby=step-model] .text-clay").allTextContents()));
await page.getByRole("tab", { name: "3D studio" }).click();
note("horizontal overflow:", await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
await page.screenshot({ path: `${out}/${layout}-full.png`, fullPage: true });
writeFileSync(`${out}/${layout}-model-log.txt`, log.join("\n"));
await browser.close();
