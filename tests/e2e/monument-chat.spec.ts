import { readFile, writeFile } from "node:fs/promises";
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
  await page.getByRole("textbox", { name: "Message Studio" }).fill(`Build me the ${name}`);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("button", { name: "Open source model" })).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\?c=/);
  await page.reload();
  await page.getByRole("button", { name: "Open source model" }).click();
  const viewer = page.getByRole("dialog", { name: `${name} 3D model viewer` });
  await expect(viewer.getByRole("button", { name: "Capture PNG" })).toBeEnabled({ timeout: 60_000 });
  await expect(viewer.locator("canvas")).toBeVisible();
  await expect(viewer.getByRole("button", { name: "Fit selected" })).toBeDisabled();
  await viewer.getByRole("button", { name: "Fit monument" }).click();
  const pngEvent = page.waitForEvent("download");
  await viewer.getByRole("button", { name: "Capture PNG" }).click();
  const png = await readFile((await (await pngEvent).path())!);
  await writeFile(info.outputPath("source-perspective.png"), png);
  await info.attach("Source model perspective", { body: png, contentType: "image/png" });
  expect(png.subarray(0, 8)).toEqual(Buffer.from("89504e470d0a1a0a", "hex"));
  expect((await sharp(png).stats()).channels[0].stdev).toBeGreaterThan(5);
  if (name === "Qutub Minar") {
    await viewer.getByRole("button", { name: "Fit site" }).click();
    const siteEvent = page.waitForEvent("download");
    await viewer.getByRole("button", { name: "Capture PNG" }).click();
    const site = await readFile((await (await siteEvent).path())!);
    expect(site.equals(png)).toBe(false);
    await viewer.getByRole("button", { name: "Fit monument" }).click();
    const canvas = viewer.locator("canvas");
    const size = await canvas.boundingBox();
    if (!size) throw new Error("The source canvas has no size.");
    await canvas.click({ position: { x: size.width * 0.52, y: size.height * 0.49 } });
    await expect(viewer.getByRole("button", { name: "Fit selected" })).toBeEnabled();
    await viewer.getByRole("button", { name: "Fit selected" }).click();
    const detailEvent = page.waitForEvent("download");
    await viewer.getByRole("button", { name: "Capture PNG" }).click();
    const detail = await readFile((await (await detailEvent).path())!);
    await writeFile(info.outputPath("source-selected.png"), detail);
    expect(detail.equals(png)).toBe(false);
    await viewer.getByRole("button", { name: "Fit monument" }).click();
  }
  if (name === "Red Fort") {
    for (const preset of ["Top", "Rear", "Left", "Right", "Isometric", "Aerial", "3D"]) {
      const button = viewer.getByRole("button", { name: preset, exact: true });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
    }
  }
  await viewer.getByRole("button", { name: "Front", exact: true }).click();
  await expect(viewer.getByRole("button", { name: "Front", exact: true })).toHaveAttribute("aria-pressed", "true");
  const frontEvent = page.waitForEvent("download");
  await viewer.getByRole("button", { name: "Capture PNG" }).click();
  const front = await readFile((await (await frontEvent).path())!);
  await writeFile(info.outputPath("source-front.png"), front);
  await info.attach("Source model front", { body: front, contentType: "image/png" });
  expect(front.subarray(0, 8)).toEqual(Buffer.from("89504e470d0a1a0a", "hex"));
  expect(front.equals(png)).toBe(false);
  const glbEvent = page.waitForEvent("download", { timeout: 60_000 });
  await viewer.getByRole("button", { name: "Export GLB" }).click();
  const glb = await readFile((await (await glbEvent).path())!);
  expect(glb.subarray(0, 4).toString("ascii")).toBe("glTF");
  expect(glb.readUInt32LE(8)).toBe(glb.length);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8"));
  expect(json.meshes.length).toBeGreaterThan(10);
});
}
