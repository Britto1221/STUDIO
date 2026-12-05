import { expect, it } from "vitest";
import sharp from "sharp";
import { sheetPdf } from "@/features/vision/sheets/pdf-export";

it("creates a real single-page PDF containing the sheet image at the selected physical size", async () => {
  const png = await sharp({ create: { width: 80, height: 60, channels: 3, background: "#c33d28" } }).png().toBuffer();
  const pdf = await sheetPdf(new Blob([new Uint8Array(png)], { type: "image/png" }), "A3", "landscape");
  const contents = Buffer.from(await pdf.arrayBuffer()).toString("latin1");
  expect(pdf.type).toBe("application/pdf");
  expect(contents).toMatch(/^%PDF-/);
  expect(contents).toMatch(/\/Type\s*\/Page\b/);
  expect(contents).toMatch(/\/Subtype\s*\/Image\b/);
  const box = contents.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
  expect(box).not.toBeNull();
  expect(Math.abs(Number(box?.[1]) * 25.4 / 72 - 420)).toBeLessThan(0.1);
  expect(Math.abs(Number(box?.[2]) * 25.4 / 72 - 297)).toBeLessThan(0.1);
});
