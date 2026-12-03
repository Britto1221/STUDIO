// Real-photo evaluation of local sketch preparation. Run with:  VITEST_EVAL=1 npx vitest run
// It writes the processed sheets for visual inspection; passing here is not proof of good output.
// sharp only decodes/encodes the files (installed by Next.js); the app itself uses Canvas.
import sharp from "sharp";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { findDuplicates, fingerprintDistance, pageWithReason, prepareSketchPhoto, sketchFingerprint } from "@/lib/image-processing/sketch";
import type { Img } from "@/lib/image-processing/ops";

const dir = join(process.cwd(), "tests/fixtures/sketches");
const out = process.env.SKETCH_OUT ?? join(process.cwd(), "test-results/sketches");

async function load(file: string): Promise<Img> {
  const { data, info } = await sharp(join(dir, file)).rotate().resize({ width: 1200, height: 1200, fit: "inside" })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
}
const save = (img: Img, path: string) =>
  sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength), { raw: { width: img.width, height: img.height, channels: 4 } }).png().toFile(path);

it("prepares every real notebook photo and reports duplicates", { timeout: 300_000 }, async () => {
  mkdirSync(out, { recursive: true });
  const files = readdirSync(dir).filter((f) => f.endsWith(".jpg")).sort();
  const prints: string[][] = [];
  for (const file of files) {
    const img = await load(file);
    const start = performance.now();
    const { image, report } = prepareSketchPhoto(img);
    console.log(file, Math.round(performance.now() - start), "ms", JSON.stringify({
      page: report.page && { coverage: +report.page.coverage.toFixed(2), corners: report.page.corners.map((p) => p.map((v) => +v.toFixed(3))) },
      ruled: report.ruled, removedPixels: report.removedPixels,
    }));
    await save(image, join(out, file.replace(".jpg", "-prepared.png")));
    const debug = pageWithReason(img);
    console.log(file, "page:", debug.reason);
    await sharp(Buffer.from(debug.mask.map((v) => v * 255)), { raw: { width: debug.w, height: debug.h, channels: 1 } }).png().toFile(join(out, file.replace(".jpg", "-mask.png")));
    if (report.page) {
      const pts = report.page.corners.map(([x, y]) => `${x * img.width},${y * img.height}`).join(" ");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${img.width}" height="${img.height}"><polygon points="${pts}" fill="none" stroke="#e0402a" stroke-width="6"/></svg>`;
      await sharp(join(dir, file)).rotate().resize({ width: 1200, height: 1200, fit: "inside" })
        .composite([{ input: Buffer.from(svg) }]).jpeg({ quality: 70 }).toFile(join(out, file.replace(".jpg", "-page.jpg")));
    }
    await save(prepareSketchPhoto(img, { removeRules: false }).image, join(out, file.replace(".jpg", "-rules-kept.png")));
    prints.push(sketchFingerprint(image));
  }
  for (let i = 0; i < files.length; i++)
    console.log(files[i], files.map((_, j) => (i === j ? "-" : fingerprintDistance(prints[i], prints[j]))).join(" "));
  const duplicates = findDuplicates(prints).map((d) => ({ ...d, file: files[d.index], of: files[d.of] }));
  console.log("duplicates", JSON.stringify(duplicates));
  expect(files.length).toBeGreaterThan(0);
});
