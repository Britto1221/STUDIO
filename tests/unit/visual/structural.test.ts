import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { makeImg } from "@/lib/image-processing/ops";
import { prepareWithoutOpenCV, processOpenCV } from "@/lib/image-processing/opencv-structural";
import { inferPlanRegions, stylePlanPixels } from "@/lib/image-processing/plan-style";
import { suggestStructuralReferences, supportsRelativeDepth } from "@/lib/image-processing/structural-plan";

const require = createRequire(import.meta.url);

describe("structural preparation", () => {
  it("selects structural references without offering photographic depth for orthographic drawings", () => {
    expect(suggestStructuralReferences("floor_plan")).toEqual(["sketch_clean", "line_art"]);
    expect(suggestStructuralReferences("hand_sketch")).toEqual(["sketch_clean", "cleaned", "line_art"]);
    expect(suggestStructuralReferences("elevation")).toEqual(["sketch_clean", "edge_map", "straight_lines"]);
    expect(suggestStructuralReferences("interior_photo", "change_material")).toEqual(["edge_map"]);
    expect(suggestStructuralReferences("material_reference")).toEqual([]);
    expect(suggestStructuralReferences("other")).toEqual(["sketch_clean"]);
    for (const kind of ["floor_plan", "site_plan", "elevation", "section"] as const) expect(supportsRelativeDepth(kind)).toBe(false);
    expect(supportsRelativeDepth("model_screenshot")).toBe(true);
  });

  it("makes a useful paper fallback without inventing straight-line detections", () => {
    const img = makeImg(16, 16, 150);
    const fallback = prepareWithoutOpenCV(img, ["cleaned", "edge_map", "straight_lines"]);
    expect(fallback.evidence).toEqual({ source: "canvas", references: ["cleaned"] });
    expect(fallback.outputs[0].image.data[0]).toBeGreaterThan(img.data[0]);
  });

  it("runs the CSP-safe OpenCV build on a synthetic room outline and preserves input pixels", async () => {
    const patch = require("../../../src/lib/image-processing/opencv-browser-loader.cjs") as (source: string) => string;
    const source = patch(readFileSync(require.resolve("@techstark/opencv-js"), "utf8"));
    const scope = { cv: undefined, importScripts() {}, atob, clearTimeout, setTimeout, console, performance };
    runInNewContext(`globalThis.self = globalThis; globalThis.location = { href: "https://example.test/worker.js" };\n${source}`,
      scope, { contextCodeGeneration: { strings: false, wasm: true } });
    const cv = scope.cv as unknown as Parameters<typeof processOpenCV>[0] & { then(ready: () => void): void };
    await new Promise<void>((resolve) => cv.then(() => resolve()));
    expect(typeof cv.Canny).toBe("function");
    const img = makeImg(128, 128);
    const blacken = (x: number, y: number) => img.data.fill(0, (y * img.width + x) * 4, (y * img.width + x) * 4 + 3);
    for (let n = 12; n < 82; n++) {
      for (const side of [12, 13, 80, 81]) {
        blacken(n, side);
        blacken(side, n);
      }
    }
    const before = img.data.slice();
    const { outputs, evidence } = processOpenCV(cv, img, ["line_art", "edge_map", "straight_lines"]);
    expect(outputs.map(({ role }) => role)).toEqual(["line_art", "edge_map", "straight_lines"]);
    const edge = outputs.find(({ role }) => role === "edge_map")?.image.data;
    expect(edge?.some((value, i) => i % 4 === 0 && value === 255)).toBe(true);
    expect(edge?.some((value, i) => i % 4 === 0 && value === 0)).toBe(true);
    expect(evidence.straightLineCount).toBeGreaterThan(2);
    expect(evidence.lines?.every(({ from, to }) => [...from, ...to].every((n) => n >= 0 && n <= 1))).toBe(true);
    const lineArt = outputs.find(({ role }) => role === "line_art")!.image;
    const automaticRegions = inferPlanRegions(img, lineArt);
    const styled = stylePlanPixels(img, "watercolour", { automaticRegions });
    expect(styled?.data[(40 * img.width + 40) * 4]).toBeLessThan(250);
    expect(styled?.data[(12 * img.width + 40) * 4]).toBe(0);
    expect(styled?.data[0]).toBe(255);
    expect(img.data).toEqual(before);
  }, 15_000);
});
