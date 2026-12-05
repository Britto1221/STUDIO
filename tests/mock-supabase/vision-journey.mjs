// Manual acceptance journey against the local stand-in (tests/mock-supabase/server.mjs on 54329, the app on 3200).
// Uploads the given drawings as one building, analyses them and records what each stage shows.
//   node tests/mock-supabase/vision-journey.mjs <out-dir> [desktop|mobile] [photo ...]
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, devices } from "@playwright/test";

if (process.env.E2E_LIVE !== "1" || process.env.E2E_GEMINI !== "1") {
  throw new Error("This manual journey uses live AI. Use the synthetic Playwright workflow during development.");
}
const base = "http://localhost:3200";
const [out = "journey-out", layout = "desktop", ...given] = process.argv.slice(2);
const files = (given.length ? given : ["school-plan-a.jpg", "school-plan-b.jpg", "school-pergola-plan.jpg", "school-curved-elevation.jpg"])
  .map((f) => (f.includes("/") ? f : `tests/fixtures/sketches/${f}`));
mkdirSync(out, { recursive: true });
const log = [];
const note = (...parts) => { const line = parts.join(" "); log.push(line); console.log(line); };

const browser = await chromium.launch();
const ctx = await browser.newContext(layout === "mobile" ? { ...devices["iPhone 14"], viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => note("pageerror:", e.message));
page.on("console", (m) => { if (m.type() === "error" || /opencv|wasm|Content Security/i.test(m.text())) note(`console.${m.type()}:`, m.text().slice(0, 300)); });
const shot = (name) => page.screenshot({ path: `${out}/${layout}-${name}.png`, fullPage: true });

await page.goto(base + "/login");
await page.getByLabel("Email", { exact: true }).fill("studio@example.test");
await page.getByLabel("Password", { exact: true }).fill("studio-k-test-pass");
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.waitForURL(/\/app\/?$/);
// The test account's own AI setting: on, with consent, so the references are read.
await page.goto(base + "/app/settings");
const ai = page.getByRole("switch", { name: "AI processing" });
if ((await ai.getAttribute("aria-checked")) !== "true") {
  await ai.click();
  await page.getByRole("button", { name: "I understand, turn on" }).click();
  await page.getByText(/^On/).first().waitFor();
}
note("AI processing:", await ai.getAttribute("aria-checked"));
await page.goto(base + "/app/vision");
await page.getByLabel("Session name", { exact: true }).fill(`Acceptance ${layout} ${new Date().toISOString().slice(0, 16)}`);
await page.getByRole("button", { name: "Start session", exact: true }).click();
await page.waitForURL(/\/app\/vision\/[0-9a-f-]{36}$/);
note("session:", page.url());

await page.getByLabel("Upload source images", { exact: true }).setInputFiles(files);
for (const f of files) await page.getByText(f.split("/").pop(), { exact: true }).first().waitFor({ timeout: 60000 });
await page.waitForTimeout(3000);
note("duplicate notices:", JSON.stringify(await page.getByText(/Same drawing as \d|Similar to \d/).allTextContents()));
await shot("1-upload");

await page.getByLabel("What do you want?").fill(process.env.JOURNEY_REQUEST ?? "Build a base 3D model of this school as one building from all the drawings. Keep the room shapes as drawn.");
const analyse = page.getByRole("button", { name: "Understand the references" });
note("understand button:", (await analyse.count()) ? (await analyse.isEnabled() ? "enabled" : "disabled") : "missing");
const t0 = Date.now();
if (await analyse.count() && await analyse.isEnabled()) {
  await analyse.click();
  await page.waitForTimeout(3000);
  await page.waitForFunction(() => !document.body.innerText.includes("Understanding your references"), null, { timeout: 560000, polling: 1000 })
    .catch((e) => note("still understanding:", e.message.slice(0, 120)));
  await page.waitForTimeout(1500);
  note("analysis finished after", Math.round((Date.now() - t0) / 1000), "s");
  note("alerts:", JSON.stringify(await page.getByRole("alert").allTextContents()));
}
await shot("2-understand");
const text = await page.locator("main").innerText();
writeFileSync(`${out}/${layout}-page.txt`, text);
note("horizontal overflow:", await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
writeFileSync(`${out}/${layout}-log.txt`, log.join("\n"));
await browser.close();
