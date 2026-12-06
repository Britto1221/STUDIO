import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { expect, test } from "./local-test";

for (const name of ["Red Fort", "Taj Mahal", "Charminar", "Qutub Minar", "Hawa Mahal"]) {
test(`builds and reopens the actual ${name} source artifact without a provider call`, async ({ page }, info) => {
  test.skip(process.env.E2E_LIVE === "1" || info.project.name !== "desktop", "Local synthetic account only.");
  test.setTimeout(150_000);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(process.env.E2E_TEST_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_TEST_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/?$/);
  await page.getByPlaceholder("Ask me anything...").fill(`Build me the ${name}`);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("button", { name: "Open source model" })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\?c=/);
  await page.reload();
  await page.getByRole("button", { name: "Open source model" }).click();
  const viewer = page.getByRole("dialog", { name: `${name} 3D model viewer` });
  await expect(viewer.getByRole("button", { name: "Capture PNG" })).toBeEnabled({ timeout: 60_000 });
  await expect(viewer.locator("canvas")).toBeVisible();
  const pngEvent = page.waitForEvent("download");
  await viewer.getByRole("button", { name: "Capture PNG" }).click();
  const png = await readFile((await (await pngEvent).path())!);
  expect(png.subarray(0, 8)).toEqual(Buffer.from("89504e470d0a1a0a", "hex"));
  expect((await sharp(png).stats()).channels[0].stdev).toBeGreaterThan(5);
  const glbEvent = page.waitForEvent("download", { timeout: 60_000 });
  await viewer.getByRole("button", { name: "Export GLB" }).click();
  const glb = await readFile((await (await glbEvent).path())!);
  expect(glb.subarray(0, 4).toString("ascii")).toBe("glTF");
  expect(glb.readUInt32LE(8)).toBe(glb.length);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8"));
  expect(json.meshes.length).toBeGreaterThan(10);
});
}
