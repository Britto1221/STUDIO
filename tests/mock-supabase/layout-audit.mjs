import { chromium, devices } from "@playwright/test";
import { mockApp as base, requireMockApp } from "./isolated-app.mjs";
const pid = "7468bf27-e741-4ff9-8c76-f3fb4c51a3b1", sid = "af450225-79a1-4af6-b015-dcb9c92f5c0d";
await requireMockApp();
const routes = ["/app", "/app/measure", "/app/measure/staircase", "/app/measure/sheet-size", "/app/projects", `/app/projects/${pid}`,
  `/app/projects/${pid}/files`, `/app/projects/${pid}/feedback`, `/app/projects/${pid}/notes`, `/app/projects/${pid}/specifications`,
  "/app/vision", `/app/vision/${sid}`, "/app/settings"];
const out = process.argv[2];
const browser = await chromium.launch();
for (const [name, opts] of [["390", { ...devices["iPhone 14"], viewport: { width: 390, height: 844 } }], ["768", { viewport: { width: 768, height: 1024 } }], ["1024", { viewport: { width: 1024, height: 768 } }], ["1440", { viewport: { width: 1440, height: 900 } }], ["1920", { viewport: { width: 1920, height: 1080 } }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.goto(base + "/login");
  await page.getByLabel("Email").fill("studio@example.test");
  await page.getByLabel("Password").fill("studio-k-test-pass");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL(/\/app\/?$/);
  for (const r of routes) {
    await page.goto(base + r, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    const info = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const sw = document.documentElement.scrollWidth;
      const wide = sw > w + 1 ? [...document.querySelectorAll("main *")].filter((e) => {
        const r = e.getBoundingClientRect(); return r.right > w + 1 && !e.closest(".rail") && getComputedStyle(e).position !== "fixed";
      }).slice(0, 3).map((e) => `${e.tagName}.${String(e.className).slice(0, 70)}`) : [];
      const small = [...document.querySelectorAll("main a, main button, main select, main input:not([type=hidden])")].filter((e) => {
        const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 32 && getComputedStyle(e).visibility !== "hidden";
      }).length;
      return { sw, w, wide, small };
    });
    const flag = info.sw > info.w + 1 ? "OVERFLOW" : "ok";
    console.log(`${name}\t${r.replace(pid, ":pid").replace(sid, ":sid")}\t${flag}\tsmallTargets=${info.small}\t${info.wide.join(" | ")}`);
    if (out) await page.screenshot({ path: `${out}/${name}-${r.replace(/[/:]/g, "_").replace(pid, "p").replace(sid, "s")}.png`, fullPage: false });
  }
  await ctx.close();
}
await browser.close();
