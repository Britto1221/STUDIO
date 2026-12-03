import { describe, expect, it } from "vitest";
import {
  applyHomography, brightnessContrast, crop, cropRect, denoise, grayscale, makeImg, mapPoints, outputSize,
  paperCleanup, perspective, rotate, runPipeline, solveHomography, threshold, type Img, type Pt,
} from "@/lib/image-processing/ops";
import { annotationPolygon, mapAnnotations, maskCoverage, rasterizePolygon } from "@/lib/image-processing/masks";
import { extractPalette } from "@/lib/image-processing/palette";
import type { Annotation } from "@/lib/vision/schemas";

const px = (img: Img, x: number, y: number) => Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));
const set = (img: Img, x: number, y: number, rgb: number[]) => img.data.set([...rgb, 255], (y * img.width + x) * 4);
const count = (m: Uint8Array) => m.reduce((s, v) => s + v, 0);

describe("tonal ops", () => {
  it("grayscale uses Rec.601 luma and keeps alpha", () => {
    const img = makeImg(1, 1);
    img.data.set([255, 0, 0, 200]);
    expect(px(grayscale(img), 0, 0)).toEqual([76, 76, 76, 200]);
  });

  it("threshold splits at the level", () => {
    const img = makeImg(2, 1);
    set(img, 0, 0, [100, 100, 100]);
    set(img, 1, 0, [180, 180, 180]);
    const out = threshold(img, 128);
    expect(px(out, 0, 0).slice(0, 3)).toEqual([0, 0, 0]);
    expect(px(out, 1, 0).slice(0, 3)).toEqual([255, 255, 255]);
  });

  it("brightness/contrast at zero is identity and does not mutate the source", () => {
    const img = makeImg(1, 1);
    img.data.set([10, 128, 240, 255]);
    expect(px(brightnessContrast(img, 0, 0), 0, 0)).toEqual([10, 128, 240, 255]);
    expect(px(brightnessContrast(img, 50, 0), 0, 0)[0]).toBeCloseTo(10 + 127.5, -1);
    expect(px(img, 0, 0)).toEqual([10, 128, 240, 255]);
  });

  it("median denoise removes an isolated speck", () => {
    const img = makeImg(7, 7);
    set(img, 3, 3, [0, 0, 0]);
    expect(px(denoise(img, 1), 3, 3)).toEqual([255, 255, 255, 255]);
    const big = makeImg(9, 9);
    for (let y = 2; y < 7; y++) for (let x = 2; x < 7; x++) set(big, x, y, [0, 0, 0]);
    expect(px(denoise(big, 2), 4, 4)).toEqual([0, 0, 0, 255]); // solid regions survive
  });

  it("paper cleanup lifts a uniformly grey paper to white", () => {
    const img = makeImg(40, 40);
    for (let p = 0; p < 1600; p++) img.data.set([200, 195, 185, 255], p * 4);
    const out = paperCleanup(img, 1);
    expect(px(out, 20, 20)[0]).toBe(255);
  });
});

describe("geometric ops", () => {
  it("crop math rounds and clamps to the image", () => {
    expect(cropRect(100, 50, { x: 0.1, y: 0.2, w: 0.5, h: 0.5 })).toEqual({ x: 10, y: 10, width: 50, height: 25 });
    expect(cropRect(100, 50, { x: 0.9, y: 0, w: 0.5, h: 1 })).toEqual({ x: 90, y: 0, width: 10, height: 50 });
    const img = makeImg(4, 4);
    set(img, 2, 1, [1, 2, 3]);
    const out = crop(img, { x: 0.5, y: 0.25, w: 0.5, h: 0.5 });
    expect([out.width, out.height]).toEqual([2, 2]);
    expect(px(out, 0, 0)).toEqual([1, 2, 3, 255]);
  });

  it("rotate 90 degrees clockwise swaps dimensions and moves pixels exactly", () => {
    const img = makeImg(3, 2);
    set(img, 0, 0, [9, 9, 9]); // top-left -> top-right after clockwise turn
    const out = rotate(img, 90);
    expect([out.width, out.height]).toEqual([2, 3]);
    expect(px(out, 1, 0)).toEqual([9, 9, 9, 255]);
    expect(mapPoints([[0, 0]], [{ op: "rotate", degrees: 90 }], 3, 2)[0]).toEqual([1, 0]);
  });

  it("rotate by an arbitrary angle expands the canvas with white", () => {
    const out = rotate(makeImg(10, 10, 0), 45);
    expect(out.width).toBe(14);
    expect(px(out, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(px(out, 7, 7).slice(0, 3)).toEqual([0, 0, 0]);
  });

  it("solves a known square -> quad homography accurately", () => {
    const src: Pt[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const dst: Pt[] = [[10, 20], [110, 30], [100, 140], [5, 120]];
    const H = solveHomography(src, dst);
    src.forEach((p, i) => {
      const [x, y] = applyHomography(H, p[0], p[1]);
      expect(x).toBeCloseTo(dst[i][0], 9);
      expect(y).toBeCloseTo(dst[i][1], 9);
    });
    // Affine case: the centre maps to the centre
    const A = solveHomography(src, [[0, 0], [2, 0], [2, 2], [0, 2]]);
    expect(applyHomography(A, 0.5, 0.5)).toEqual([1, 1]);
    expect(() => solveHomography(src, [[0, 0], [0, 0], [1, 1], [2, 2]])).toThrow();
  });

  it("perspective rectifies a quad and maps its corners to the output corners", () => {
    const img = makeImg(100, 100);
    const corners: Pt[] = [[0.2, 0.1], [0.8, 0.2], [0.9, 0.9], [0.1, 0.8]];
    const out = perspective(img, corners);
    expect(outputSize([{ op: "perspective", corners }], 100, 100)).toEqual({ width: out.width, height: out.height });
    const mapped = mapPoints(corners, [{ op: "perspective", corners }], 100, 100);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((c, i) => {
      expect(mapped[i][0]).toBeCloseTo(c[0], 6);
      expect(mapped[i][1]).toBeCloseTo(c[1], 6);
    });
  });

  it("pipeline is non-destructive and chains dimensions", () => {
    const img = makeImg(20, 10, 100);
    const out = runPipeline(img, [{ op: "crop", region: { x: 0, y: 0, w: 0.5, h: 1 } }, { op: "rotate", degrees: -90 }, { op: "threshold", level: 50 }]);
    expect([out.width, out.height]).toEqual([10, 10]);
    expect(px(out, 5, 5)[0]).toBe(255);
    expect(px(img, 0, 0)[0]).toBe(100);
  });
});

describe("mask rasterisation", () => {
  it("fills a rectangle with exact pixel bounds", () => {
    const m = rasterizePolygon([[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]], 8, 8);
    expect(count(m)).toBe(16);
    expect(m[2 * 8 + 2]).toBe(1);
    expect(m[1 * 8 + 1]).toBe(0);
    expect(m[5 * 8 + 5]).toBe(1);
    expect(m[6 * 8 + 6]).toBe(0);
  });

  it("fills a triangle about half its bounding box and never outside the image", () => {
    const m = rasterizePolygon([[0, 0], [1, 0], [0, 1]], 100, 100);
    expect(count(m)).toBeGreaterThan(4900);
    expect(count(m)).toBeLessThan(5100);
    const clipped = rasterizePolygon([[-0.5, -0.5], [1.5, -0.5], [1.5, 1.5], [-0.5, 1.5]], 10, 10);
    expect(count(clipped)).toBe(100);
  });

  const ann = (id: string, intent: Annotation["intent"], points: [number, number][], shape: Annotation["shape"] = "rect"): Annotation =>
    ({ id, shape, points, label: id, elementId: null, intent, note: "", dimension: null, hidden: false });

  it("selects annotations by intent and treats a rect as its bounding box", () => {
    const list = [ann("a", "preserve", [[0, 0], [0.5, 0.5]]), ann("b", "modify", [[0.5, 0.5], [1, 1]])];
    expect(annotationPolygon(list[0])).toEqual([[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]]);
    expect(count(maskCoverage(list, 10, 10, "preserve"))).toBe(25);
    expect(count(maskCoverage(list, 10, 10, "modify"))).toBe(25);
    expect(count(maskCoverage(list, 10, 10, "unspecified"))).toBe(0);
    expect(count(maskCoverage(list, 10, 10, "all"))).toBe(50);
  });

  it("re-registers annotations through a crop", () => {
    const [a] = mapAnnotations([ann("a", "modify", [[0.5, 0], [1, 0.5]])], [{ op: "crop", region: { x: 0.5, y: 0, w: 0.5, h: 1 } }], 100, 100);
    expect(a.shape).toBe("polygon");
    expect(a.points[0]).toEqual([0, 0]);
    expect(a.points[2]).toEqual([1, 0.5]);
  });

  it("drops excluded regions before a later rotation expands the image canvas", () => {
    const regions = [ann("outside", "preserve", [[0.42, 0.1], [0.48, 0.2]])];
    const output = mapAnnotations(regions, [
      { op: "crop", region: { x: 0.5, y: 0, w: 0.5, h: 1 } },
      { op: "rotate", degrees: 45 },
    ], 100, 100);
    expect(output).toEqual([]);
  });

  it("clips crossing polygon edges without moving their visible intersections", () => {
    const regions = [ann("triangle", "modify", [[0, 0], [1, 0], [1, 1]], "polygon")];
    const [result] = mapAnnotations(regions, [{ op: "crop", region: { x: 0.5, y: 0, w: 0.5, h: 1 } }], 100, 100);
    expect(result.points).toContainEqual([0, 0.5]);
  });
});

describe("palette", () => {
  it("finds the dominant colours with ratios", () => {
    const img = makeImg(10, 10);
    for (let p = 0; p < 30; p++) img.data.set([162, 78, 54, 255], p * 4);
    const pal = extractPalette(img, 4);
    expect(pal[0]).toEqual({ hex: "#ffffff", ratio: 0.7 });
    expect(pal[1]).toEqual({ hex: "#a24e36", ratio: 0.3 });
  });
});
