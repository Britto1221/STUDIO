// Manual acceptance: progressive modelling in a project. Creates a project (REST, as the test user, through RLS),
// analyses the drawings in a session of that project, builds and saves the model, reloads, then makes a sequence of
// conversational changes (each one live model call), undoes one, saves, and restores an earlier revision.
//   node tests/mock-supabase/vision-progressive.mjs <out-dir> [desktop|mobile]
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, devices } from "@playwright/test";

if (process.env.E2E_LIVE !== "1" || process.env.E2E_GEMINI !== "1") {
  throw new Error("This manual journey uses live AI. Use the synthetic Playwright workflow during development.");
}
const base = "http://localhost:3200", api = "http://localhost:54329";
const [out = "progressive-out", layout = "desktop"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const log = [];
const note = (...parts) => { const line = parts.join(" "); log.push(line); console.log(line); };
const save = () => writeFileSync(`${out}/${layout}-progressive-log.txt`, log.join("\n"));

// Project as setup data, through the same PostgREST and RLS the app uses.
const headers = { apikey: "mock-publishable-key-for-local-tests", "content-type": "application/json" };
const token = await fetch(`${api}/auth/v1/token?grant_type=password`, {
  method: "POST", headers, body: JSON.stringify({ email: "studio@example.test", password: "studio-k-test-pass" }),
}).then((r) => r.json());
const [project] = await fetch(`${api}/rest/v1/projects`, {
  method: "POST", headers: { ...headers, authorization: `Bearer ${token.access_token}`, prefer: "return=representation" },
  body: JSON.stringify({ name: `School acceptance ${new Date().toISOString().slice(0, 16)}`, typology: "School" }),
}).then((r) => r.json());
note("project:", project?.id ?? JSON.stringify(project));

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const ctx = await browser.newContext(layout === "mobile" ? { ...devices["iPhone 14"], viewport: { width: 390, height: 844 } } : { viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on("pageerror", (e) => note("pageerror:", e.message));
const modelText = () => page.locator("section[aria-labelledby=step-model]").innerText().catch(() => "");
const shot = (name) => page.locator("section[aria-labelledby=step-model]").screenshot({ path: `${out}/${layout}-${name}.png` }).catch(() => {});

await page.goto(base + "/login");
await page.getByLabel("Email", { exact: true }).fill("studio@example.test");
await page.getByLabel("Password", { exact: true }).fill("studio-k-test-pass");
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.waitForURL(/\/app\/?$/);
await page.goto(base + "/app/vision");
await page.getByLabel("Session name", { exact: true }).fill("Progressive school model");
await page.getByLabel("Project (optional)").selectOption(project.id);
await page.getByRole("button", { name: "Start session", exact: true }).click();
await page.waitForURL(/\/app\/vision\/[0-9a-f-]{36}$/);
const sessionUrl = page.url();
note("session:", sessionUrl);

const files = ["school-plan-a.jpg", "school-plan-b.jpg", "school-pergola-plan.jpg", "school-curved-elevation.jpg"].map((f) => `tests/fixtures/sketches/${f}`);
await page.getByLabel("Upload source images", { exact: true }).setInputFiles(files);
for (const f of files) await page.getByText(f.split("/").pop(), { exact: true }).first().waitFor({ timeout: 60000 });
await page.waitForTimeout(2000);
await page.getByLabel("What do you want?").fill("Reconstruct this school as one building from the four drawings and keep the room shapes as drawn.");
await page.getByRole("button", { name: "Understand the references" }).click();
await page.waitForTimeout(3000);
await page.waitForFunction(() => !document.body.innerText.includes("Understanding your references"), null, { timeout: 560000, polling: 1000 });
note("alerts after understanding:", JSON.stringify(await page.getByRole("alert").allTextContents()));

await page.getByRole("button", { name: "Build the model" }).first().click();
await page.getByRole("region", { name: "3D reference" }).waitFor({ timeout: 60000 });
await page.getByRole("button", { name: "Save to project" }).click();
await page.getByText("Saved to the project").waitFor({ timeout: 30000 }).then(() => note("saved base model")).catch(() => note("save: no confirmation"));
await shot("1-base");

await page.reload();
await page.getByRole("heading", { name: "The model" }).waitFor({ timeout: 60000 });
await page.getByRole("region", { name: "3D reference" }).waitFor({ timeout: 60000 }).then(() => note("after reload: model is shown"))
  .catch(() => note("after reload: NO model"));
note("after reload text:", (await modelText()).slice(0, 300).replace(/\n+/g, " | "));

async function change(label, text, selection = []) {
  const box = page.getByLabel("Describe the change");
  await box.fill(text);
  if (selection.length) await page.getByLabel("Limit the change to").selectOption(selection).catch((e) => note("selection failed:", e.message.slice(0, 100)));
  await page.getByRole("button", { name: "Preview the change" }).click();
  await page.getByRole("button", { name: "Preview the change" }).waitFor({ timeout: 180000 });
  const section = page.locator("section[aria-labelledby=change-assistant]");
  const preview = (await section.innerText()).replace(/\n+/g, " | ");
  note(`[${label}] preview:`, preview.slice(0, 700));
  const apply = page.getByRole("button", { name: "Apply the change" });
  if (await apply.count() && await apply.isEnabled()) {
    await apply.click();
    await page.waitForTimeout(1500);
    note(`[${label}] applied`);
  } else {
    note(`[${label}] NOT applied`);
    if (await page.getByRole("button", { name: "Discard" }).count()) await page.getByRole("button", { name: "Discard" }).click();
  }
  await shot(label);
  save();
}

await change("2-add-storey", "Add a first floor above the ground floor with the same layout.");
await change("3-floor-height", "Make the first floor 3.6 m high.");
await change("4-glaze-art-room", "Make the curved art room walls fully glazed.");
await change("5-pergola", "Extend the pergola by 2 m at its end.");
await change("6-material", "Make the toilet block walls brick. Change nothing else.");
await change("7-room-edit", "Make the staff room 1 m longer on its east side.");

const levels = await page.getByRole("group", { name: "Storeys shown" }).innerText().catch(() => "(no storey control)");
note("storeys shown control:", levels.replace(/\n+/g, " | "));
await page.getByRole("button", { name: "Undo" }).click();
await page.waitForTimeout(800);
note("after undo:", (await modelText()).slice(0, 200).replace(/\n+/g, " | "));
await page.getByRole("button", { name: "Save to project" }).click().catch(() => note("no Save to project after undo"));
await page.getByText("Saved to the project").waitFor({ timeout: 30000 }).catch(() => {});

await page.reload();
await page.getByRole("heading", { name: "The model" }).waitFor({ timeout: 60000 });
const history = page.locator("section[aria-labelledby=revision-history]");
note("revisions:", (await history.innerText().catch(() => "(no revision history)")).replace(/\n+/g, " | ").slice(0, 600));
const restore = history.getByRole("button", { name: "Restore this version" });
if (await restore.count()) {
  await restore.last().click();
  await page.waitForTimeout(2500);
  note("after restore:", (await page.locator("main").innerText()).match(/Earlier version restored[^\n]*/)?.[0] ?? "(no restore message)");
}
await shot("8-restored");
note("horizontal overflow:", await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth));
save();
await browser.close();
