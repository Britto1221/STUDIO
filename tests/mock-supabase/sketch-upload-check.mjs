// Manual check against the local stand-in: uploads the four notebook photos to a new Vision session
// on a phone-sized viewport, then reports the duplicate notice and the cleaned-sketch asset.
import { chromium, devices } from "@playwright/test";
import { mockApp as base, requireMockApp } from "./isolated-app.mjs";
const out = process.argv[2];
await requireMockApp();
const files = ["school-plan-a.jpg", "school-pergola-plan.jpg", "school-plan-b.jpg", "school-curved-elevation.jpg"].map((f) => `tests/fixtures/sketches/${f}`);
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["iPhone 14"], viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto(base + "/login");
await page.getByLabel("Email", { exact: true }).fill("studio@example.test");
await page.getByLabel("Password", { exact: true }).fill("studio-k-test-pass");
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.waitForURL(/\/app\/?$/);
await page.goto(base + "/app/vision");
await page.getByLabel("Session name", { exact: true }).fill(`Notebook sketches ${Date.now()}`);
await page.getByRole("button", { name: "Start session", exact: true }).click();
await page.waitForURL(/\/app\/vision\/[0-9a-f-]{36}$/);
const t0 = Date.now();
await page.getByLabel("Upload source images", { exact: true }).setInputFiles(files);
for (const f of files) await page.getByText(f.split("/").pop(), { exact: true }).waitFor({ timeout: 60000 });
console.log("uploaded 4 in", Date.now() - t0, "ms; counter:", await page.getByText(/^\d\/4$/).textContent());
await page.getByText(/Same drawing as \d|Similar to \d/).first().waitFor({ timeout: 60000 }).catch(() => console.log("no duplicate notice within 60s"));
console.log("duplicate notices:", await page.getByText(/Same drawing as \d|Similar to \d/).allTextContents(), "after", Date.now() - t0, "ms");
console.log("upload button disabled at 4:", await page.getByRole("button", { name: /add|upload/i }).first().isDisabled().catch(() => "n/a"));
if (out) await page.screenshot({ path: `${out}/sources.png`, fullPage: true });
await page.getByText("Prepare reference images", { exact: true }).click();
const t1 = Date.now();
await page.getByText("Cleaned sketch").first().waitFor({ timeout: 90000 }).catch(() => console.log("no Cleaned sketch within 90s"));
console.log("cleaned sketch visible after", Date.now() - t1, "ms");
await page.waitForTimeout(1500);
const prepared = page.getByText("Cleaned sketch").first().locator("xpath=ancestor::*[.//img][1]");
if (out) {
  await page.screenshot({ path: `${out}/prepare.png`, fullPage: true });
  await prepared.screenshot({ path: `${out}/cleaned.png` }).catch((e) => console.log("crop failed", e.message));
}
console.log("removed notebook lines option:", await page.getByLabel(/Remove notebook lines/).isChecked().catch(() => "not found"));
console.log("horizontal overflow:", await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
await browser.close();
