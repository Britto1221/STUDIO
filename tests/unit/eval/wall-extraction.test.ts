import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processOpenCV } from "@/lib/image-processing/opencv-structural";
import {
  buildWallJunctionGraphStageB,
  filterWallCandidatesStageA,
  type WallCandidate,
} from "@/lib/image-processing/wall-extraction";
import { makeImg } from "@/lib/image-processing/ops";
import type { StructuralLine } from "@/lib/image-processing/structural-plan";
import { validateGeometry } from "@/lib/geometry/validate";
import type { Geometry } from "@/lib/vision/schemas";

const require = createRequire(import.meta.url);
const OUT_DIR = "test-results/wall-extraction-implementation";

const FIXTURES = [
  { id: "complex-house", file: "tests/fixtures/real-floor-plans/complex-house.jpg" },
  { id: "tower-house", file: "tests/fixtures/real-floor-plans/tower-house.jpg" },
  { id: "ramsey-house", file: "tests/fixtures/real-floor-plans/ramsey-house.png" },
  { id: "synthetic-12x8", file: "tests/fixtures/real-floor-plans/synthetic-residential-12x8.png" },
] as const;

async function loadOpenCv() {
  const patch = require(path.resolve("src/lib/image-processing/opencv-browser-loader.cjs")) as (s: string) => string;
  const source = patch(readFileSync(require.resolve("@techstark/opencv-js"), "utf8"));
  const scope: Record<string, unknown> = { cv: undefined, importScripts() {}, atob, clearTimeout, setTimeout, console, performance };
  runInNewContext(
    `globalThis.self = globalThis; globalThis.location = { href: "https://example.test/worker.js" };\n${source}`,
    scope,
    { contextCodeGeneration: { strings: false, wasm: true } },
  );
  const cv = scope.cv as Parameters<typeof processOpenCV>[0] & { then(cb: () => void): void };
  await new Promise<void>((resolve) => cv.then(() => resolve()));
  return { cv };
}

function makeCandidate(id: string, x1: number, y1: number, x2: number, y2: number, w = 500, h = 500, isPaired = false): WallCandidate {
  const len = Math.hypot(x2 - x1, y2 - y1);
  return {
    id,
    from: [x1 / (w - 1), y1 / (h - 1)],
    to: [x2 / (w - 1), y2 / (h - 1)],
    pxFrom: [x1, y1],
    pxTo: [x2, y2],
    lengthPx: len,
    angleRad: Math.atan2(y2 - y1, x2 - x1),
    inkSupport: 0.9,
    isPaired,
    estimatedThicknessPx: isPaired ? 8 : null,
    confidence: isPaired ? "high" : "medium",
    provenance: isPaired ? "verified" : "inferred",
    status: "retained",
  };
}

describe("Stage A: Text, dimension, furniture, and stair-tread suppression", () => {
  it("suppresses isolated text glyphs, sheet borders, short furniture strokes, and stair-tread stacks while keeping orthogonal and angled walls", () => {
    const w = 400;
    const h = 400;
    const lineArt = makeImg(w, h, 255);
    const drawH = (x0: number, x1: number, y: number) => {
      for (let x = x0; x <= x1; x++) {
        for (let dy = -1; dy <= 1; dy++) {
          const idx = ((y + dy) * w + x) * 4;
          lineArt.data[idx] = 0; lineArt.data[idx + 1] = 0; lineArt.data[idx + 2] = 0;
        }
      }
    };
    const drawV = (x: number, y0: number, y1: number) => {
      for (let y = y0; y <= y1; y++) {
        for (let dx = -1; dx <= 1; dx++) {
          const idx = (y * w + (x + dx)) * 4;
          lineArt.data[idx] = 0; lineArt.data[idx + 1] = 0; lineArt.data[idx + 2] = 0;
        }
      }
    };

    // Double-line outer wall (top + angled bay segment)
    drawH(40, 260, 40);
    drawH(40, 260, 48);
    // Angled bay wall (connected segment)
    for (let t = 0; t <= 80; t++) {
      const idx = ((40 + t) * w + (260 + t)) * 4;
      lineArt.data[idx] = 0; lineArt.data[idx + 1] = 0; lineArt.data[idx + 2] = 0;
      const idx2 = ((46 + t) * w + (260 + t)) * 4;
      lineArt.data[idx2] = 0; lineArt.data[idx2 + 1] = 0; lineArt.data[idx2 + 2] = 0;
    }
    // Vertical interior partition
    drawV(140, 48, 280);

    // Small isolated text glyphs ("BEDROOM" dots near 100,150) — disconnected < 22px
    for (let gx = 80; gx <= 120; gx += 8) drawH(gx, gx + 4, 150);

    // Stair tread cluster (5 closely spaced rungs of length 44px)
    for (let s = 0; s < 5; s++) drawH(200, 244, 220 + s * 6);

    // Sheet border line at bottom edge
    drawH(10, 390, 396);

    const rawLines: StructuralLine[] = [
      { from: [40 / 399, 40 / 399], to: [260 / 399, 40 / 399] }, // outer top
      { from: [40 / 399, 48 / 399], to: [260 / 399, 48 / 399] }, // outer top inner face
      { from: [260 / 399, 40 / 399], to: [340 / 399, 120 / 399] }, // angled bay
      { from: [260 / 399, 46 / 399], to: [340 / 399, 126 / 399] }, // angled bay pair
      { from: [140 / 399, 48 / 399], to: [140 / 399, 280 / 399] }, // vertical partition
      { from: [80 / 399, 150 / 399], to: [124 / 399, 150 / 399] }, // text span across disconnected letters
      { from: [200 / 399, 220 / 399], to: [244 / 399, 220 / 399] }, // stair 1
      { from: [200 / 399, 226 / 399], to: [244 / 399, 226 / 399] }, // stair 2
      { from: [200 / 399, 232 / 399], to: [244 / 399, 232 / 399] }, // stair 3
      { from: [200 / 399, 238 / 399], to: [244 / 399, 238 / 399] }, // stair 4
      { from: [200 / 399, 244 / 399], to: [244 / 399, 244 / 399] }, // stair 5
      { from: [10 / 399, 396 / 399], to: [390 / 399, 396 / 399] }, // sheet border
      { from: [160 / 399, 310 / 399], to: [188 / 399, 310 / 399] }, // short unpaired furniture edge
    ];

    const stageA = filterWallCandidatesStageA(rawLines, lineArt);
    expect(stageA.retainedWalls.length).toBe(5); // 2 outer + 2 angled + 1 partition
    expect(stageA.metrics.rejectionBreakdown.isolated_glyph_or_furniture).toBeGreaterThanOrEqual(2);
    expect(stageA.metrics.rejectionBreakdown.stair_tread_cluster).toBe(5);
    expect(stageA.metrics.rejectionBreakdown.sheet_border).toBe(1);
  });
});

describe("Stage B: Wall-junction graph, snapping, ambiguity rejection, and determinism", () => {
  it("merges collinear pairs, detects L/T/cross junctions, snaps small gaps, rejects ambiguous snaps, and is deterministic", () => {
    const candidates: WallCandidate[] = [
      // Outer horizontal pair (should merge into 1 wall edge with estimated thickness)
      makeCandidate("top-outer", 50, 50, 350, 50, 500, 500, true),
      makeCandidate("top-inner", 50, 58, 350, 58, 500, 500, true),
      // Right vertical with small 5px gap at top corner (should L-snap)
      makeCandidate("right", 352, 56, 352, 300, 500, 500, true),
      // Bottom horizontal forming L with right
      makeCandidate("bottom", 50, 300, 350, 300, 500, 500, true),
      // Left vertical
      makeCandidate("left", 50, 55, 50, 300, 500, 500, true),
      // Vertical partition stopping 6px short of top wall (T-junction snap)
      makeCandidate("partition-t", 200, 62, 200, 298, 500, 500, false),
      // Crossing horizontal partition (Cross-junction)
      makeCandidate("partition-cross", 52, 180, 348, 180, 500, 500, false),
    ];

    const run1 = buildWallJunctionGraphStageB(candidates, 500, 500);
    const run2 = buildWallJunctionGraphStageB(candidates, 500, 500);
    expect(run1).toEqual(run2); // Strict determinism

    // Collinear pair merged cleanly into 1 top wall (6 total edges instead of 7)
    expect(run1.walls).toHaveLength(6);
    expect(run1.snapAdjustments.some((s) => s.reason === "corner_merge")).toBe(true);
    expect(run1.snapAdjustments.some((s) => s.reason === "t_junction_snap")).toBe(true);
    expect(run1.junctions.some((j) => j.kind === "L")).toBe(true);
    expect(run1.junctions.some((j) => j.kind === "T")).toBe(true);

    // Canonical conversion + validateGeometry passes cleanly on snapped walls with no self-intersections
    const scaleM = 12 / 300;
    const toWorld = ([x, y]: [number, number]): [number, number] => [x * 499 * scaleM, (1 - y) * 499 * scaleM];
    const xs = run1.walls.flatMap((w) => [toWorld(w.from)[0], toWorld(w.to)[0]]);
    const ys = run1.walls.flatMap((w) => [toWorld(w.from)[1], toWorld(w.to)[1]]);
    const geom: Geometry = {
      basis: { kind: "proportional", note: "synthetic 12m / 300px validation scale" },
      units: "m",
      floor: [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
        [Math.min(...xs), Math.max(...ys)],
      ],
      walls: run1.walls.map((w) => ({
        id: w.id,
        a: toWorld(w.from),
        b: toWorld(w.to),
        height: 2.9,
        thickness: 0.23,
        provenance: w.provenance === "verified" ? "observed" : "inferred",
      })),
      openings: [],
      furniture: [],
      ceiling: false,
      materials: { floor: "#d8cfc2", walls: "#f4f1ea", ceiling: "#ffffff", roof: "#7c6a58" },
      roof: { kind: "none", pitchDeg: 0 },
    };
    const val = validateGeometry(geom);
    expect(val.errors).toEqual([]);
  });

  it("rejects ambiguous multi-target corner snaps when two distinct corners lie at nearly equal distance", () => {
    const candidates: WallCandidate[] = [
      makeCandidate("anchor-left", 100, 100, 100, 220, 500, 500),
      makeCandidate("anchor-right", 112, 100, 112, 220, 500, 500),
      // Endpoint at (106, 95) is ~7.8px from both (100, 100) and (112, 100) — must reject snap!
      makeCandidate("probe", 106, 95, 220, 95, 500, 500),
    ];
    const graph = buildWallJunctionGraphStageB(candidates, 500, 500);
    expect(graph.rejectedAmbiguous.length).toBeGreaterThanOrEqual(1);
  });

  it("does not merge collinear walls across an intersecting perpendicular junction", () => {
    const candidates: WallCandidate[] = [
      makeCandidate("h-left", 50, 200, 240, 200, 500, 500, true),
      makeCandidate("h-right", 252, 200, 440, 200, 500, 500, true),
      // Perpendicular crossing wall at x=246 blocks collinear over-merging across the junction
      makeCandidate("v-cross", 246, 80, 246, 360, 500, 500, true),
      // Collinear pair with a 6px gap and NO crossing junction SHOULD still merge
      makeCandidate("free-a", 50, 400, 180, 400, 500, 500, true),
      makeCandidate("free-b", 186, 400, 320, 400, 500, 500, true),
    ];
    const graph = buildWallJunctionGraphStageB(candidates, 500, 500);
    expect(graph.walls.length).toBe(4); // h-left, h-right, v-cross kept distinct; free-a + free-b merged
    expect(graph.walls.some((w) => w.mergedFromIds.includes("h-left") && w.mergedFromIds.includes("h-right"))).toBe(false);
    expect(graph.walls.some((w) => w.mergedFromIds.includes("free-a") && w.mergedFromIds.includes("free-b"))).toBe(true);
  });

  it("rejects wider cabinetry pairing that would shift an established wall centerline and rejects diverging pairs", () => {
    const outerA = makeCandidate("outer-a", 40, 50, 40, 450, 500, 500, true);
    outerA.estimatedThicknessPx = 5;
    const outerB = makeCandidate("outer-b", 45, 50, 45, 450, 500, 500, true);
    outerB.estimatedThicknessPx = 5;
    // Adjacent kitchen counter front line 14px inward from outer-a — must NOT pull outer wall inward
    const counter = makeCandidate("counter", 54, 100, 54, 340, 500, 500, false);
    // Diverging pair (> divergenceTol) — must NOT merge
    const divA = makeCandidate("div-a", 200, 100, 380, 100, 500, 500, false);
    const divB = makeCandidate("div-b", 200, 102, 380, 112, 500, 500, false);

    const graph = buildWallJunctionGraphStageB([outerA, outerB, counter, divA, divB], 500, 500);
    const outerMerged = graph.walls.find((w) => w.mergedFromIds.includes("outer-a"));
    expect(outerMerged).toBeDefined();
    expect(outerMerged!.mergedFromIds).toContain("outer-b");
    expect(outerMerged!.mergedFromIds).not.toContain("counter");
    expect(Math.abs(outerMerged!.pxFrom[0] - 42.5)).toBeLessThanOrEqual(3);
    expect(graph.walls.some((w) => w.mergedFromIds.includes("div-a") && w.mergedFromIds.includes("div-b"))).toBe(false);
  });
});

describe("Documented Fixture Validation & Stage C Eligibility", () => {
  it("runs Stage A + B across all 4 documented fixtures, writes before/after overlays, and evaluates Stage C gating", async () => {
    mkdirSync(OUT_DIR, { recursive: true });
    const { cv } = await loadOpenCv();
    const cvAny = cv as unknown as {
      Mat: new () => { data32S: Int32Array; delete(): void };
      matFromImageData(d: unknown): { delete(): void };
      cvtColor(s: unknown, d: unknown, code: number): void;
      GaussianBlur(s: unknown, d: unknown, k: unknown, sigma: number): void;
      Canny(s: unknown, d: unknown, t1: number, t2: number): void;
      HoughLinesP(e: unknown, l: unknown, r: number, th: number, thresh: number, minL: number, maxG: number): void;
      Size: new (w: number, h: number) => unknown;
      COLOR_RGBA2GRAY: number;
    };

    const results: Record<string, unknown>[] = [];
    for (const fix of FIXTURES) {
      const decoded = await sharp(fix.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const { width, height } = decoded.info;
      const rgba = new Uint8ClampedArray(decoded.data);

      const { outputs, evidence } = processOpenCV(cv, { width, height, data: rgba }, ["line_art", "edge_map", "straight_lines"]);
      const lineArt = outputs.find((o) => o.role === "line_art")!.image;
      expect(evidence.wallFilterMetrics).toBeDefined();
      expect(evidence.wallGraph).toBeDefined();

      const src = cvAny.matFromImageData({ width, height, data: rgba });
      const gray = new cvAny.Mat();
      const blurred = new cvAny.Mat();
      const edges = new cvAny.Mat();
      const detected = new cvAny.Mat();
      cvAny.cvtColor(src, gray, cvAny.COLOR_RGBA2GRAY);
      cvAny.GaussianBlur(gray, blurred, new cvAny.Size(3, 3), 0.65);
      cvAny.Canny(blurred, edges, 40, 120);
      const side = Math.max(width, height);
      cvAny.HoughLinesP(edges, detected, 1, Math.PI / 180, Math.max(15, Math.round(side / 45)), side * 0.04, side * 0.008);
      const coords = detected.data32S;
      const rawLines: StructuralLine[] = [];
      for (let i = 0; i + 3 < coords.length; i += 4) {
        const [x1, y1, x2, y2] = coords.subarray(i, i + 4);
        rawLines.push({ from: [x1 / (width - 1), y1 / (height - 1)], to: [x2 / (width - 1), y2 / (height - 1)] });
      }
      src.delete(); gray.delete(); blurred.delete(); edges.delete(); detected.delete();

      const stageA = filterWallCandidatesStageA(rawLines, lineArt);
      const stageB = buildWallJunctionGraphStageB(stageA.retainedWalls, width, height);

      // Test Stage C canonical conversion + validateGeometry()
      const scaleM = 15 / Math.max(width, height);
      const toW = ([nx, ny]: [number, number]): [number, number] => [nx * (width - 1) * scaleM, (1 - ny) * (height - 1) * scaleM];
      const allPts = stageB.walls.flatMap((w) => [toW(w.from), toW(w.to)]);
      const xs = allPts.map((p) => p[0]);
      const ys = allPts.map((p) => p[1]);
      const geom: Geometry = {
        basis: { kind: "proportional", note: `stage-b proportional 15m / ${Math.max(width, height)}px` },
        units: "m",
        floor: xs.length ? [
          [Math.min(...xs) - 0.5, Math.min(...ys) - 0.5],
          [Math.max(...xs) + 0.5, Math.min(...ys) - 0.5],
          [Math.max(...xs) + 0.5, Math.max(...ys) + 0.5],
          [Math.min(...xs) - 0.5, Math.max(...ys) + 0.5],
        ] : [[0, 0], [1, 0], [1, 1], [0, 1]],
        walls: stageB.walls.map((w) => ({
          id: w.id,
          a: toW(w.from),
          b: toW(w.to),
          height: 2.9,
          thickness: 0.23,
          provenance: w.provenance === "verified" ? "observed" : "inferred",
        })),
        openings: [],
        furniture: [],
        ceiling: false,
        materials: { floor: "#d8cfc2", walls: "#f4f1ea", ceiling: "#ffffff", roof: "#7c6a58" },
        roof: { kind: "none", pitchDeg: 0 },
      };
      const val = validateGeometry(geom);

      // Distinct visual conventions overlay:
      // red dashed = rejected Stage A lines; amber = uncertain/medium-low Stage B;
      // bright blue = high-confidence verified Stage B; green dot = L/T/cross junctions.
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <rect width="100%" height="100%" fill="rgba(255,255,255,0.52)"/>
        ${stageA.rejectedCandidates.map((c) =>
          `<line x1="${c.pxFrom[0]}" y1="${c.pxFrom[1]}" x2="${c.pxTo[0]}" y2="${c.pxTo[1]}" stroke="#d32f2f" stroke-width="1.2" stroke-dasharray="4 3" stroke-opacity="0.65"/>`).join("")}
        ${stageB.walls.filter((w) => w.confidence !== "high").map((w) =>
          `<line x1="${w.pxFrom[0]}" y1="${w.pxFrom[1]}" x2="${w.pxTo[0]}" y2="${w.pxTo[1]}" stroke="#ef6c00" stroke-width="2.2" stroke-dasharray="6 3"/>`).join("")}
        ${stageB.walls.filter((w) => w.confidence === "high").map((w) =>
          `<line x1="${w.pxFrom[0]}" y1="${w.pxFrom[1]}" x2="${w.pxTo[0]}" y2="${w.pxTo[1]}" stroke="#0d47a1" stroke-width="3"/>`).join("")}
        ${stageB.junctions.filter((j) => j.kind !== "endpoint").map((j) =>
          `<circle cx="${j.pxPoint[0]}" cy="${j.pxPoint[1]}" r="4" fill="#2e7d32" stroke="#fff" stroke-width="1"/>`).join("")}
      </svg>`;

      const overlayPath = path.join(OUT_DIR, `${fix.id}-stage-a-b-overlay.png`);
      await sharp(fix.file).resize(width, height).composite([{ input: Buffer.from(svg) }]).png().toFile(overlayPath);
      const overlaySha256 = createHash("sha256").update(readFileSync(overlayPath)).digest("hex");

      results.push({
        id: fix.id,
        dimensions: `${width}x${height}`,
        rawHoughLines: stageA.metrics.rawCount,
        rejectedCount: stageA.metrics.rejectedCount,
        rejectionBreakdown: stageA.metrics.rejectionBreakdown,
        retainedCandidates: stageA.metrics.retainedCount,
        mergedWallEdges: stageB.walls.length,
        highConfidenceWalls: stageB.walls.filter((w) => w.confidence === "high").length,
        junctionCount: stageB.junctions.filter((j) => j.kind !== "endpoint").length,
        danglingEndpoints: stageB.junctions.filter((j) => j.kind === "endpoint").length,
        snapAdjustments: stageB.snapAdjustments.length,
        rejectedAmbiguous: stageB.rejectedAmbiguous.length,
        validationErrors: val.errors.length,
        validationWarnings: val.warnings.length,
        overlayPath,
        overlaySha256,
      });
    }

    writeFileSync(path.join(OUT_DIR, "metrics.json"), JSON.stringify(results, null, 2));
    expect(results).toHaveLength(4);
    // Verify false-positive reduction across all 4 fixtures
    for (const r of results) {
      expect(Number(r.rejectedCount)).toBeGreaterThan(0);
      expect(Number(r.validationErrors)).toBe(0);
    }
  }, 60_000);
});
