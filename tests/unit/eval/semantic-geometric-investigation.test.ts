import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { Analysis } from "@/lib/vision/schemas";
import { buildSketchModel } from "@/lib/vision/sketch-model";
import { buildingFromSketch } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";
import { renderModelViews } from "@/lib/geometry/software-render";
import { processOpenCV } from "@/lib/image-processing/opencv-structural";
import { floorPlanCases, tracedAnalysis } from "../../fixtures/real-floor-plans/traces";

const require = createRequire(import.meta.url);
const LIVE_RESULT_PATH = "test-results/luna-single-request-live-2/execution-result.json";
const COMPLEX_HOUSE_PATH = "tests/fixtures/real-floor-plans/complex-house.jpg";

async function loadOpenCv() {
  const patch = require(path.resolve("src/lib/image-processing/opencv-browser-loader.cjs")) as (src: string) => string;
  const source = patch(readFileSync(require.resolve("@techstark/opencv-js"), "utf8"));
  const scope: Record<string, unknown> = { cv: undefined, importScripts() {}, atob, clearTimeout, setTimeout, console, performance };
  runInNewContext(
    `globalThis.self = globalThis; globalThis.location = { href: "https://example.test/worker.js" };\n${source}`,
    scope,
    { contextCodeGeneration: { strings: false, wasm: true } },
  );
  const cv = scope.cv as Parameters<typeof processOpenCV>[0] & { then(cb: () => void): void };
  await new Promise<void>((resolve) => cv.then(() => resolve()));
  // Wrap in a plain object because OpenCV's Emscripten module defines `.then(cb)` passing `cv` back,
  // which causes an infinite microtask unwrap loop if returned directly from an async function.
  return { cv };
}

describe("Semantic + Geometric floor-plan reconstruction investigation (offline)", () => {
  it("extracts 7 non-overlapping paper regions matching Luna room labels 1:1, while exposing raw contour defects in validateGeometry", async () => {
    const { cv } = await loadOpenCv();
    const decoded = await sharp(COMPLEX_HOUSE_PATH).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height } = decoded.info;
    const rgba = new Uint8ClampedArray(decoded.data);

    const { outputs, evidence } = processOpenCV(cv, { width, height, data: rgba }, ["line_art", "edge_map", "straight_lines"]);
    expect(evidence.source).toBe("opencv");
    expect(evidence.straightLineCount).toBeGreaterThan(200);
    const lineData = outputs.find((o) => o.role === "line_art")!.image.data;

    // Extract connected components mirroring inferPlanRegions
    const total = width * height;
    const reg = new Uint16Array(total);
    for (let p = 0; p < total; p++) {
      const i = p * 4;
      if (lineData[i] === 0 || Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 220) reg[p] = 65535;
    }
    const queue = new Int32Array(total);
    let len = 0;
    const components: { id: number; normBox: { x: number; y: number; w: number; h: number } }[] = [];
    const minArea = Math.max(32, total * 0.005);
    const minSpan = Math.max(5, Math.min(width, height) * 0.045);
    const inset = Math.max(1, Math.round(Math.min(width, height) * 0.015));
    const enq = (p: number) => { if (reg[p] !== 0) return; reg[p] = 65535; queue[len++] = p; };
    for (let st = 0; st < total; st++) {
      if (reg[st] !== 0) continue;
      len = 0; enq(st);
      let left = width, right = 0, top = height, bottom = 0;
      for (let r = 0; r < len; r++) {
        const p = queue[r], x = p % width, y = Math.floor(p / width);
        if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
        if (x > 0) enq(p - 1); if (x < width - 1) enq(p + 1);
        if (y > 0) enq(p - width); if (y < height - 1) enq(p + width);
      }
      const across = right - left + 1, down = bottom - top + 1;
      const enclosed = left >= inset && right < width - inset && top >= inset && bottom < height - inset;
      if (!enclosed || len < minArea || len > total * 0.45 || across < minSpan || down < minSpan || len < across * down * 0.5) continue;
      const id = components.length + 1;
      components.push({ id, normBox: { x: left / width, y: top / height, w: across / width, h: down / height } });
      for (let i = 0; i < len; i++) reg[queue[i]] = id;
    }

    // 7 distinct enclosed room regions extracted deterministically
    expect(components).toHaveLength(7);

    const lunaRaw = JSON.parse(readFileSync(LIVE_RESULT_PATH, "utf8")) as { text: string };
    const analysis = Analysis.parse(JSON.parse(lunaRaw.text));
    const lunaSpaces = analysis.elements.filter((e) => e.type === "space" && e.region);
    expect(lunaSpaces).toHaveLength(7);

    const iou = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => {
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      const inter = ix * iy;
      const union = a.w * a.h + b.w * b.h - inter;
      return union > 0 ? inter / union : 0;
    };

    const matchedIds = new Set<string>();
    const cvAny = cv as unknown as {
      Mat: { zeros(h: number, w: number, t: number): { data: Uint8Array; delete(): void }; new(): { rows: number; intAt(r: number, c: number): number; delete(): void } };
      MatVector: new () => { size(): number; get(i: number): { delete(): void }; delete(): void };
      CV_8UC1: number;
      findContours(m: unknown, c: unknown, h: unknown, mode: number, method: number): void;
      contourArea(c: unknown): number;
      arcLength(c: unknown, closed: boolean): number;
      approxPolyDP(c: unknown, a: unknown, eps: number, closed: boolean): void;
    };

    for (const comp of components) {
      const match = lunaSpaces.map((s) => ({ s, score: iou(comp.normBox, s.region!) })).sort((a, b) => b.score - a.score)[0];
      expect(match.score).toBeGreaterThan(0.45);
      matchedIds.add(match.s.id);

      const mask = cvAny.Mat.zeros(height, width, cvAny.CV_8UC1);
      for (let p = 0; p < total; p++) if (reg[p] === comp.id) mask.data[p] = 255;
      const contours = new cvAny.MatVector();
      const hierarchy = new cvAny.Mat();
      cvAny.findContours(mask, contours, hierarchy, 0, 2);
      let best: { delete(): void } | null = null, bestArea = 0;
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i);
        const a = cvAny.contourArea(c);
        if (a > bestArea) { best?.delete(); best = c; bestArea = a; } else c.delete();
      }
      const approx = new cvAny.Mat();
      const peri = cvAny.arcLength(best, true);
      cvAny.approxPolyDP(best, approx, Math.max(2.5, 0.004 * peri), true);
      const pts: [number, number][] = [];
      for (let r = 0; r < approx.rows && pts.length < 48; r++) {
        pts.push([Math.min(1, Math.max(0, approx.intAt(r, 0) / width)), Math.min(1, Math.max(0, approx.intAt(r, 1) / height))]);
      }
      best?.delete(); approx.delete(); contours.delete(); hierarchy.delete(); mask.delete();
      match.s.shape = { kind: "polygon", points: pts, center: null, radiusX: null, radiusY: null };
      match.s.provenance = "inferred";
    }

    // All 7 semantic room labels matched cleanly 1:1
    expect(matchedIds.size).toBe(7);

    // Feeding raw paper flood-fill contours into buildingFromSketch surfaces exact geometric defects:
    // door-swing pinch vertices self-intersect in validateGeometry, and 0 openings / 0 stairs are placed.
    const sketch = buildSketchModel(analysis);
    expect(sketch).not.toBeNull();
    expect(sketch!.spaces.every((s) => s.provenance === "inferred")).toBe(true);
    const built = buildingFromSketch(sketch!, [width / height]);
    expect(built.geometry).not.toBeNull();
    const validation = validateGeometry(built.geometry!);
    expect(validation.errors.length).toBeGreaterThan(0);
    expect(validation.errors.every((e) => /crosses itself/i.test(e.message))).toBe(true);
    expect(built.geometry!.openings).toHaveLength(0);
    expect(built.geometry!.stairs ?? []).toHaveLength(0);
  }, 30_000);

  it("confirms traced centerline Case B reference builds valid canonical geometry without slab self-intersections", () => {
    const complexCase = floorPlanCases.find((c) => c.file === "complex-house.jpg")!;
    const analysis = Analysis.parse(tracedAnalysis(complexCase));
    const sketch = buildSketchModel(analysis)!;
    const built = buildingFromSketch(sketch, [complexCase.width / complexCase.height]);
    const validation = validateGeometry(built.geometry!);
    expect(validation.errors).toEqual([]);
    expect(built.geometry!.openings).toHaveLength(7);
    expect(built.geometry!.stairs).toHaveLength(1);
    const renders = renderModelViews(built.geometry!, ["top", "axonometric"], { width: 480, height: 320 });
    expect(renders).toHaveLength(2);
  });
});
