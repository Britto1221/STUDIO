import { expect, test } from "@playwright/test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SheetBoard } from "../../src/features/vision/sheets/board";
import { sheetPrintDocument } from "../../src/features/vision/sheets/print";

const paperDimensions = { A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297] } as const;
const samplePlan = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="180" height="120" viewBox="0 0 180 120"><path d="M20 20H160V100H20ZM90 20V100M20 60H56M122 60H160" fill="none" stroke="#252827" stroke-width="2"/></svg>')}`;

test("exports a single page for every specified physical sheet size and orientation", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "The print document is independent of the screen viewport.");
  const title = "Canal Archive & Reading Room";
  const sizes = Object.entries(paperDimensions) as [keyof typeof paperDimensions, readonly [number, number]][];
  for (const [size, [short, long]] of sizes) {
    for (const orientation of ["portrait", "landscape"] as const) {
      const [width, height] = orientation === "portrait" ? [short, long] : [long, short];
      const markup = renderToStaticMarkup(createElement(SheetBoard, {
        title, kind: "competition_sheet", size, orientation,
        sections: [
          { id: "concept", text: "Retain the front entrance and brick facade." },
          { id: "plans", image: { label: "Courtyard floor plan", src: samplePlan } },
          { id: "annotations", text: "Confirmed roof height — 4.2 m" },
        ],
      }));
      await page.setContent(sheetPrintDocument(markup, title, size, orientation));
      await expect(page.getByText("Confirmed roof height — 4.2 m")).toBeVisible();
      expect(await page.getByRole("img", { name: "Courtyard floor plan" }).evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(180);
      const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString("latin1");
      const box = pdf.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/);
      expect(box, `${size} ${orientation} PDF page box`).not.toBeNull();
      expect(pdf.match(/\/Count (\d+)/)?.[1], `${size} ${orientation} page count`).toBe("1");
      // Chromium's PDF writer rounds the physical page dimensions to a fraction of a millimetre.
      expect(Math.abs(Number(box?.[1]) * 25.4 / 72 - width)).toBeLessThan(0.35);
      expect(Math.abs(Number(box?.[2]) * 25.4 / 72 - height)).toBeLessThan(0.35);
      expect(pdf).toMatch(/\/Type\s*\/Font\b/);
    }
  }
});
