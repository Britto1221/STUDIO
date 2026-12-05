// Manual acceptance: the parts of progressive modelling that need no AI call. Opens a session that belongs to a
// project and already has a model, saves it to the project, reloads, makes a material-only change and a manual
// geometry change (wall height), undoes, saves, reloads, and restores an earlier revision.
//   node tests/mock-supabase/vision-manual-edits.mjs <session-url> <out-dir> [desktop|mobile]
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, devices } from "@playwright/test";
import { mockApp, requireMockApp } from "./isolated-app.mjs";

const [sessionUrl, out = "manual-out", layout = "desktop"] = process.argv.slice(2);
await requireMockApp(sessionUrl);
mkdirSync(out, { recursive: true });
const log = [];
const note = (...parts) => { const line = parts.join(" "); log.push(line); console.log(line); };

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext(layout === "mobile" ? { ...devices["iPhone 14"], viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => note("pageerror:", e.message));
page.on("dialog", (d) => { note("dialog:", d.message().slice(0, 200)); void d.accept(); });
const model = page.locator("section[aria-labelledby=step-model]");
const shot = (name) => model.screenshot({ path: `${out}/${layout}-${name}.png` }).catch(() => {});
const saved = () => page.getByText("Saved to the project", { exact: true }).isVisible();
const geometryJson = async () => JSON.parse(await page.getByLabel("Geometry coordinates and measurements").inputValue());
const summary = (g) => ({
  walls: g.walls.length, slabs: g.slabs?.length ?? 0, openings: g.openings.length, levels: g.levels?.map((l) => `${l.name}:${l.height}`),
  wallColour: g.materials.walls, firstWallHeight: g.walls[0]?.height, confirmedWalls: g.walls.filter((w) => w.provenance === "confirmed").length,
});

await page.goto(`${mockApp}/login`);
await page.getByLabel("Email", { exact: true }).fill("studio@example.test");
await page.getByLabel("Password", { exact: true }).fill("studio-k-test-pass");
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.waitForURL(/\/app\/?$/);
await page.goto(sessionUrl);
await page.getByRole("heading", { name: "The model" }).waitFor({ timeout: 60000 });
await page.getByRole("region", { name: "3D reference" }).waitFor({ timeout: 60000 });
note("on open, saved to project:", await saved());

if (!(await saved())) {
  await page.getByRole("button", { name: "Save to project" }).click();
  await page.getByText("Saved to the project", { exact: true }).waitFor({ timeout: 30000 }).catch(() => {});
  note("after save, saved to project:", await saved(), "| alerts:", JSON.stringify(await page.getByRole("alert").allTextContents()));
}
await page.getByText("Edit dimensions and materials").click();
const base = await geometryJson();
note("base:", JSON.stringify(summary(base)));
await shot("m1-base");

await page.reload();
await page.getByRole("region", { name: "3D reference" }).waitFor({ timeout: 60000 });
note("after reload, saved to project:", await saved());

// Material-only correction: the wall colour.
await page.getByText("Edit dimensions and materials").click();
await page.locator("label", { hasText: /^walls$/i }).locator("input[type=color]").fill("#a0522d");
await page.waitForTimeout(800);
const coloured = await geometryJson();
note("after colour:", JSON.stringify(summary(coloured)));
note("material-only change kept geometry:", JSON.stringify(coloured.walls) === JSON.stringify(base.walls) && JSON.stringify(coloured.slabs) === JSON.stringify(base.slabs));
await shot("m2-colour");

// Manual geometry change: the first level 0.3 m higher, every wall on it with it.
const raised = structuredClone(coloured);
for (const wall of raised.walls) if (wall.base === 0) wall.height = +(wall.height + 0.3).toFixed(3);
if (raised.levels?.[0]) raised.levels[0].height = +(raised.levels[0].height + 0.3).toFixed(3);
await page.getByLabel("Geometry coordinates and measurements").fill(JSON.stringify(raised, null, 2));
await page.getByRole("button", { name: "Apply geometry" }).click();
await page.waitForTimeout(800);
note("apply geometry message:", (await page.locator("section").getByRole("status").allTextContents()).join(" | ").slice(0, 300));
note("after raise:", JSON.stringify(summary(await geometryJson())));
await shot("m3-raised");

await page.getByRole("button", { name: "Undo" }).click();
await page.waitForTimeout(800);
note("after undo:", JSON.stringify(summary(await geometryJson())));
await page.getByRole("button", { name: "Redo" }).click();
await page.waitForTimeout(800);
note("after redo:", JSON.stringify(summary(await geometryJson())));

await page.getByRole("button", { name: "Save to project" }).click();
await page.getByText("Saved to the project", { exact: true }).waitFor({ timeout: 30000 }).catch(() => {});
note("saved edited model:", await saved());
await page.reload();
await page.getByRole("region", { name: "3D reference" }).waitFor({ timeout: 60000 });
await page.getByText("Edit dimensions and materials").click();
note("after reload:", JSON.stringify(summary(await geometryJson())), "| saved:", await saved());

const history = page.locator("section[aria-labelledby=revision-history]");
if (await history.count()) {
  await history.getByRole("button", { name: "Show earlier versions" }).click();
  await page.waitForTimeout(1500);
  note("revisions:", (await history.innerText()).replace(/\n+/g, " | ").slice(0, 500));
  const restore = history.getByRole("button", { name: "Restore this version" });
  if (await restore.count()) {
    await restore.first().click();
    await page.waitForTimeout(3000);
    note("restore message:", (await history.innerText()).match(/Restored[^|\n]*|Nothing[^|\n]*|could not[^|\n]*/)?.[0] ?? "(none)");
    note("after restore:", JSON.stringify(summary(await geometryJson())));
  }
} else note("no revision history section");
await shot("m4-restored");
note("horizontal overflow:", await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
writeFileSync(`${out}/${layout}-manual-log.txt`, log.join("\n"));
await browser.close();
