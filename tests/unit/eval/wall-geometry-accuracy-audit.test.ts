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
  type SnappedWallEdge,
  type WallJunction,
} from "@/lib/image-processing/wall-extraction";
import type { StructuralLine } from "@/lib/image-processing/structural-plan";

const require = createRequire(import.meta.url);
const AUDIT_DIR = "test-results/wall-geometry-accuracy-audit";

type Pt = [number, number];
type Box = [number, number, number, number]; // [x0, y0, x1, y1]
type RefWall = { id: string; a: Pt; b: Pt; kind: "exterior" | "interior" };
type RefFixture = {
  id: string;
  file: string;
  tolPx: number;
  refWalls: RefWall[];
  refJunctions: Pt[];
  uncertainBoxes: Box[];
  fpZones: { label: FpCategory; box: Box }[];
};

type FpCategory =
  | "furniture_attached_or_interior"
  | "ceiling_coffer_beam"
  | "stair_contamination"
  | "sheet_border_or_divider"
  | "door_swing_or_text"
  | "duplicate_or_spurious_parallel";

type DanglingClass =
  | "legitimate_wall_termination"
  | "missing_connection"
  | "detection_failure"
  | "non_structural_fragment"
  | "ambiguous_or_uncertain";

const FIXTURE_REFS: RefFixture[] = [
  {
    id: "synthetic-12x8",
    file: "tests/fixtures/real-floor-plans/synthetic-residential-12x8.png",
    tolPx: 12,
    refWalls: [
      { id: "syn-top", a: [166, 188.5], b: [695, 188.5], kind: "exterior" },
      { id: "syn-bot", a: [166, 568], b: [695, 568], kind: "exterior" },
      { id: "syn-left", a: [166, 188.5], b: [166, 568], kind: "exterior" },
      { id: "syn-right", a: [695, 188.5], b: [695, 568], kind: "exterior" },
      { id: "syn-v1", a: [379, 188.5], b: [379, 568], kind: "interior" },
      { id: "syn-v2", a: [488, 188.5], b: [488, 568], kind: "interior" },
      { id: "syn-h-west", a: [166, 374], b: [379, 374], kind: "interior" },
      { id: "syn-h-east", a: [488, 371], b: [695, 371], kind: "interior" },
      { id: "syn-bath", a: [379, 316], b: [488, 316], kind: "interior" },
    ],
    refJunctions: [
      [166, 188.5], [379, 188.5], [488, 188.5], [695, 188.5],
      [166, 374], [379, 374], [379, 316], [488, 316], [488, 371], [695, 371],
      [166, 568], [379, 568], [488, 568], [695, 568],
    ],
    uncertainBoxes: [],
    fpZones: [],
  },
  {
    id: "complex-house",
    file: "tests/fixtures/real-floor-plans/complex-house.jpg",
    tolPx: 14,
    refWalls: [
      { id: "cx-left", a: [34, 128], b: [34, 542], kind: "exterior" },
      { id: "cx-bot", a: [34, 544], b: [773, 546], kind: "exterior" },
      { id: "cx-right", a: [771, 124], b: [773, 546], kind: "exterior" },
      { id: "cx-top-r", a: [530, 125], b: [771, 124], kind: "exterior" },
      { id: "cx-step", a: [530, 125], b: [530, 157], kind: "exterior" },
      { id: "cx-top-c", a: [286, 157], b: [530, 157], kind: "exterior" },
      { id: "cx-bay-lret", a: [34, 128], b: [96, 128], kind: "exterior" },
      { id: "cx-bay-lv", a: [96, 128], b: [96, 80], kind: "exterior" },
      { id: "cx-bay-l45", a: [96, 80], b: [140, 27], kind: "exterior" },
      { id: "cx-bay-top", a: [140, 27], b: [234, 27], kind: "exterior" },
      { id: "cx-bay-r45", a: [234, 27], b: [286, 80], kind: "exterior" },
      { id: "cx-bay-rv", a: [286, 80], b: [286, 157], kind: "exterior" },
      { id: "cx-kit-liv", a: [288, 157], b: [292, 367], kind: "interior" },
      { id: "cx-pantry-n", a: [34, 307], b: [172, 307], kind: "interior" },
      { id: "cx-pantry-s", a: [34, 347], b: [172, 347], kind: "interior" },
      { id: "cx-kit-hall", a: [240, 307], b: [290, 307], kind: "interior" },
      { id: "cx-laundry-v", a: [172, 307], b: [172, 467], kind: "interior" },
      { id: "cx-bath-n", a: [154, 443], b: [295, 444], kind: "interior" },
      { id: "cx-bath-w", a: [154, 443], b: [155, 543], kind: "interior" },
      { id: "cx-ent-bath", a: [295, 367], b: [295, 544], kind: "interior" },
      { id: "cx-spine", a: [292, 367], b: [771, 367], kind: "interior" },
      { id: "cx-ent-fam", a: [529, 367], b: [529, 545], kind: "interior" },
    ],
    refJunctions: [
      [34, 128], [96, 128], [96, 80], [140, 27], [234, 27], [286, 80], [286, 157],
      [530, 157], [530, 125], [771, 124], [773, 546], [529, 545], [295, 544],
      [155, 543], [34, 542], [34, 307], [34, 347], [172, 307], [172, 347],
      [292, 367], [529, 367], [771, 367], [295, 444], [154, 443],
    ],
    uncertainBoxes: [
      [428, 360, 535, 470], // Staircase enclosure vs treads
      [730, 210, 775, 275], // Fireplace jog on right exterior wall
    ],
    fpZones: [
      { label: "furniture_attached_or_interior", box: [45, 132, 200, 295] }, // Kitchen perimeter + island counters
      { label: "furniture_attached_or_interior", box: [320, 175, 745, 355] }, // Dining table + Living sofas/tables
      { label: "furniture_attached_or_interior", box: [540, 405, 765, 538] }, // Family armchairs/sofa/console
      { label: "furniture_attached_or_interior", box: [255, 450, 290, 535] }, // Bath vanity
      { label: "door_swing_or_text", box: [0, 0, 842, 120] }, // BRH 87.50 / north arrow
      { label: "door_swing_or_text", box: [340, 535, 515, 569] }, // Front door swing/threshold
    ],
  },
  {
    id: "tower-house",
    file: "tests/fixtures/real-floor-plans/tower-house.jpg",
    tolPx: 26,
    refWalls: [
      { id: "tw-left", a: [108, 25], b: [108, 1265], kind: "exterior" },
      { id: "tw-top-l", a: [108, 25], b: [580, 25], kind: "exterior" },
      { id: "tw-top-r", a: [580, 62], b: [1175, 62], kind: "exterior" },
      { id: "tw-right-up", a: [1175, 62], b: [1175, 565], kind: "exterior" },
      { id: "tw-bot-l", a: [108, 1265], b: [555, 1265], kind: "exterior" },
      { id: "tw-bot-r", a: [795, 1240], b: [1100, 1240], kind: "exterior" },
      { id: "tw-lib-din-h", a: [108, 725], b: [580, 725], kind: "interior" },
      { id: "tw-spine-v", a: [580, 25], b: [580, 1265], kind: "interior" },
      { id: "tw-draw-hall-h", a: [580, 595], b: [1175, 565], kind: "interior" },
      { id: "tw-hall-porch-v", a: [925, 580], b: [925, 1240], kind: "interior" },
      { id: "tw-stair-top", a: [580, 965], b: [925, 965], kind: "interior" },
      { id: "tw-wc-h", a: [795, 1100], b: [925, 1100], kind: "interior" },
    ],
    refJunctions: [
      [108, 25], [580, 25], [580, 62], [1175, 62], [1175, 565],
      [108, 725], [580, 725], [580, 595], [925, 580], [925, 965],
      [580, 965], [108, 1265], [555, 1265], [925, 1240],
    ],
    uncertainBoxes: [
      [540, 1185, 815, 1385], // Curved semicircular stair bay
      [930, 565, 1410, 1250], // Porch, garden/tradesmen exterior steps
      [0, 1390, 1415, 1493],   // Scale bar footer
    ],
    fpZones: [
      { label: "ceiling_coffer_beam", box: [140, 95, 555, 680] },   // Library ceiling coffers
      { label: "ceiling_coffer_beam", box: [600, 110, 1140, 540] }, // Drawing room ceiling coffers
      { label: "ceiling_coffer_beam", box: [140, 755, 555, 1210] }, // Dining room ceiling coffers
      { label: "stair_contamination", box: [590, 1000, 790, 1230] }, // Staircase interior treads/railings
    ],
  },
  {
    id: "ramsey-house",
    file: "tests/fixtures/real-floor-plans/ramsey-house.png",
    tolPx: 12,
    refWalls: [
      // Second Floor Plan (upper left + north wing)
      { id: "rm-2f-top", a: [108, 134], b: [435, 134], kind: "exterior" },
      { id: "rm-2f-bot", a: [108, 253], b: [347, 253], kind: "exterior" },
      { id: "rm-2f-left", a: [108, 134], b: [108, 253], kind: "exterior" },
      { id: "rm-2f-right", a: [334, 134], b: [334, 253], kind: "exterior" },
      { id: "rm-2f-v1", a: [187, 134], b: [187, 253], kind: "interior" },
      { id: "rm-2f-v2", a: [249, 134], b: [249, 253], kind: "interior" },
      { id: "rm-2f-wing-n", a: [280, 38], b: [415, 38], kind: "exterior" },
      { id: "rm-2f-wing-w", a: [280, 38], b: [280, 134], kind: "exterior" },
      { id: "rm-2f-wing-e", a: [415, 38], b: [415, 134], kind: "exterior" },
      // First Floor Plan (bottom right + kitchen wing)
      { id: "rm-1f-top", a: [252, 290], b: [568, 290], kind: "exterior" },
      { id: "rm-1f-bot", a: [252, 428], b: [509, 428], kind: "exterior" },
      { id: "rm-1f-left", a: [252, 290], b: [252, 428], kind: "exterior" },
      { id: "rm-1f-right", a: [509, 290], b: [509, 428], kind: "exterior" },
      { id: "rm-1f-v1", a: [358, 290], b: [358, 428], kind: "interior" },
      { id: "rm-1f-v2", a: [416, 290], b: [416, 428], kind: "interior" },
      { id: "rm-1f-kit-n", a: [454, 200], b: [595, 200], kind: "exterior" },
      { id: "rm-1f-kit-s", a: [454, 309], b: [595, 309], kind: "exterior" },
      { id: "rm-1f-kit-w", a: [454, 200], b: [454, 309], kind: "exterior" },
      { id: "rm-1f-kit-e", a: [595, 200], b: [595, 309], kind: "exterior" },
    ],
    refJunctions: [
      [108, 134], [108, 253], [187, 134], [187, 253], [249, 134], [249, 253], [334, 134], [334, 253],
      [280, 38], [415, 38], [280, 134], [415, 134],
      [252, 290], [252, 428], [358, 290], [358, 428], [416, 290], [416, 428], [509, 290], [509, 428],
      [454, 200], [595, 200], [454, 309], [595, 309],
    ],
    uncertainBoxes: [
      [485, 28, 575, 120],  // Door schedule table
      [85, 290, 225, 360],  // Scale bars
      [75, 155, 108, 235],  // 2F fireplace chimney jog
      [505, 330, 528, 395], // 1F fireplace chimney jog
    ],
    fpZones: [
      { label: "sheet_border_or_divider", box: [50, 15, 639, 42] },    // Top drawing border
      { label: "sheet_border_or_divider", box: [50, 452, 639, 505] },  // Bottom + title block border
      { label: "sheet_border_or_divider", box: [50, 15, 72, 495] },    // Left drawing border
      { label: "sheet_border_or_divider", box: [610, 15, 639, 495] },  // Right drawing border
      { label: "stair_contamination", box: [190, 138, 248, 195] },     // 2F stair
      { label: "stair_contamination", box: [360, 295, 412, 385] },     // 1F stair
      { label: "stair_contamination", box: [458, 205, 508, 285] },     // Kitchen stair
    ],
  },
];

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

function pointToSegDist(p: Pt, a: Pt, b: Pt): { dist: number; t: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { dist: Math.hypot(p[0] - a[0], p[1] - a[1]), t: 0 };
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return { dist: Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)), t };
}

function angleDiffDeg(a1: Pt, b1: Pt, a2: Pt, b2: Pt): number {
  const ang1 = Math.atan2(b1[1] - a1[1], b1[0] - a1[0]);
  const ang2 = Math.atan2(b2[1] - a2[1], b2[0] - a2[0]);
  let diff = Math.abs((ang1 - ang2) * (180 / Math.PI)) % 180;
  if (diff > 90) diff = 180 - diff;
  return diff;
}

function inBox(p: Pt, box: Box): boolean {
  return p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3];
}

function segInBox(a: Pt, b: Pt, box: Box): boolean {
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return inBox(mid, box) || (inBox(a, box) && inBox(b, box));
}

function matchSegmentToRefs(a: Pt, b: Pt, refWalls: RefWall[], tolPx: number): RefWall | null {
  let best: { wall: RefWall; score: number } | null = null;
  for (const rw of refWalls) {
    if (angleDiffDeg(a, b, rw.a, rw.b) > 14) continue;
    const d1 = pointToSegDist(a, rw.a, rw.b);
    const d2 = pointToSegDist(b, rw.a, rw.b);
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const dm = pointToSegDist(mid, rw.a, rw.b);
    if (dm.dist <= tolPx && (d1.dist <= tolPx * 1.4 || d2.dist <= tolPx * 1.4)) {
      const overlap = Math.abs(d1.t - d2.t);
      if (overlap > 0.05 && (!best || dm.dist < best.score)) {
        best = { wall: rw, score: dm.dist };
      }
    }
  }
  return best ? best.wall : null;
}

function classifyFp(a: Pt, b: Pt, zones: { label: FpCategory; box: Box }[]): FpCategory {
  for (const z of zones) {
    if (segInBox(a, b, z.box)) return z.label;
  }
  return "duplicate_or_spurious_parallel";
}

function scoreSegmentSet(
  segments: { id: string; a: Pt; b: Pt }[],
  ref: RefFixture,
) {
  const tp: { id: string; a: Pt; b: Pt; refId: string }[] = [];
  const fp: { id: string; a: Pt; b: Pt; reason: FpCategory }[] = [];
  const uncertain: { id: string; a: Pt; b: Pt }[] = [];
  const coveredIntervals = new Map<string, [number, number][]>();

  for (const s of segments) {
    const matched = matchSegmentToRefs(s.a, s.b, ref.refWalls, ref.tolPx);
    if (matched) {
      tp.push({ ...s, refId: matched.id });
      const t1 = pointToSegDist(s.a, matched.a, matched.b).t;
      const t2 = pointToSegDist(s.b, matched.a, matched.b).t;
      const lo = Math.min(t1, t2);
      const hi = Math.max(t1, t2);
      const arr = coveredIntervals.get(matched.id) ?? [];
      arr.push([lo, hi]);
      coveredIntervals.set(matched.id, arr);
    } else if (ref.uncertainBoxes.some((bx) => segInBox(s.a, s.b, bx))) {
      uncertain.push(s);
    } else {
      fp.push({ ...s, reason: classifyFp(s.a, s.b, ref.fpZones) });
    }
  }

  let refCoveredCount = 0;
  let totalRefLen = 0;
  let coveredRefLen = 0;
  const fnRefs: RefWall[] = [];
  for (const rw of ref.refWalls) {
    const len = Math.hypot(rw.b[0] - rw.a[0], rw.b[1] - rw.a[1]);
    totalRefLen += len;
    const intervals = (coveredIntervals.get(rw.id) ?? []).sort((x, y) => x[0] - y[0]);
    let mergedLen = 0;
    let curLo = -1;
    let curHi = -1;
    for (const [lo, hi] of intervals) {
      if (lo > curHi) {
        if (curHi > curLo) mergedLen += curHi - curLo;
        curLo = lo;
        curHi = hi;
      } else {
        curHi = Math.max(curHi, hi);
      }
    }
    if (curHi > curLo) mergedLen += curHi - curLo;
    coveredRefLen += mergedLen * len;
    if (mergedLen >= 0.45) {
      refCoveredCount++;
    } else {
      fnRefs.push(rw);
    }
  }

  const scoredCount = tp.length + fp.length;
  const precision = scoredCount > 0 ? tp.length / scoredCount : 0;
  const recall = ref.refWalls.length > 0 ? refCoveredCount / ref.refWalls.length : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const lengthRecall = totalRefLen > 0 ? coveredRefLen / totalRefLen : 0;
  const fpByReason: Record<FpCategory, number> = {
    furniture_attached_or_interior: 0,
    ceiling_coffer_beam: 0,
    stair_contamination: 0,
    sheet_border_or_divider: 0,
    door_swing_or_text: 0,
    duplicate_or_spurious_parallel: 0,
  };
  for (const item of fp) fpByReason[item.reason]++;

  return {
    totalCandidates: segments.length,
    scoredCount,
    tpCount: tp.length,
    fpCount: fp.length,
    uncertainExcludedCount: uncertain.length,
    fnRefCount: fnRefs.length,
    refCoveredCount,
    refTotalCount: ref.refWalls.length,
    precision: Number(precision.toFixed(3)),
    recall: Number(recall.toFixed(3)),
    f1: Number(f1.toFixed(3)),
    fpRate: Number((scoredCount > 0 ? fp.length / scoredCount : 0).toFixed(3)),
    fnRate: Number((1 - recall).toFixed(3)),
    lengthRecall: Number(lengthRecall.toFixed(3)),
    fpByReason,
    tp,
    fp,
    uncertain,
    fnRefs,
  };
}

function classifyDanglingEndpoints(
  junctions: WallJunction[],
  wallById: Map<string, SnappedWallEdge>,
  tpIds: Set<string>,
  ref: RefFixture,
) {
  const counts: Record<DanglingClass, number> = {
    legitimate_wall_termination: 0,
    missing_connection: 0,
    detection_failure: 0,
    non_structural_fragment: 0,
    ambiguous_or_uncertain: 0,
  };
  const items: { pt: Pt; kind: DanglingClass }[] = [];
  for (const j of junctions) {
    if (j.kind !== "endpoint") continue;
    const wall = wallById.get(j.wallIds[0]);
    if (!wall) continue;
    if (ref.uncertainBoxes.some((bx) => inBox(j.pxPoint, bx))) {
      counts.ambiguous_or_uncertain++;
      items.push({ pt: j.pxPoint, kind: "ambiguous_or_uncertain" });
      continue;
    }
    if (!tpIds.has(wall.id)) {
      counts.non_structural_fragment++;
      items.push({ pt: j.pxPoint, kind: "non_structural_fragment" });
      continue;
    }
    // Endpoint belongs to a TP wall: check if it lies near a reference junction (missed corner/T) or mid-wall (door/truncated)
    const nearRefJ = ref.refJunctions.some((rj) => Math.hypot(j.pxPoint[0] - rj[0], j.pxPoint[1] - rj[1]) <= ref.tolPx * 2.2);
    if (nearRefJ) {
      counts.missing_connection++;
      items.push({ pt: j.pxPoint, kind: "missing_connection" });
    } else {
      const matched = matchSegmentToRefs(wall.pxFrom, wall.pxTo, ref.refWalls, ref.tolPx);
      const tEnd = matched ? pointToSegDist(j.pxPoint, matched.a, matched.b).t : 0.5;
      if (tEnd > 0.08 && tEnd < 0.92) {
        counts.legitimate_wall_termination++;
        items.push({ pt: j.pxPoint, kind: "legitimate_wall_termination" });
      } else {
        counts.detection_failure++;
        items.push({ pt: j.pxPoint, kind: "detection_failure" });
      }
    }
  }
  return { counts, items };
}

describe("Wall Geometry Accuracy & Reconstruction Readiness Audit", () => {
  it("evaluates Raw vs Stage A/B accuracy, FPs, junctions, and dangling endpoints across all 4 fixtures", async () => {
    mkdirSync(AUDIT_DIR, { recursive: true });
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

    const auditSummary: Record<string, unknown>[] = [];
    for (const ref of FIXTURE_REFS) {
      const decoded = await sharp(ref.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const { width, height } = decoded.info;
      const rgba = new Uint8ClampedArray(decoded.data);
      const { outputs } = processOpenCV(cv, { width, height, data: rgba }, ["line_art", "edge_map", "straight_lines"]);
      const lineArt = outputs.find((o) => o.role === "line_art")!.image;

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
      const rawSegments: { id: string; a: Pt; b: Pt }[] = [];
      for (let i = 0; i + 3 < coords.length; i += 4) {
        const [x1, y1, x2, y2] = coords.subarray(i, i + 4);
        rawLines.push({ from: [x1 / (width - 1), y1 / (height - 1)], to: [x2 / (width - 1), y2 / (height - 1)] });
        rawSegments.push({ id: `raw-${i / 4 + 1}`, a: [x1, y1], b: [x2, y2] });
      }
      src.delete(); gray.delete(); blurred.delete(); edges.delete(); detected.delete();

      const stageA = filterWallCandidatesStageA(rawLines, lineArt);
      const stageB = buildWallJunctionGraphStageB(stageA.retainedWalls, width, height);

      const rawScore = scoreSegmentSet(rawSegments, ref);
      const stageBSegments = stageB.walls.map((w) => ({ id: w.id, a: w.pxFrom, b: w.pxTo }));
      const stageBScore = scoreSegmentSet(stageBSegments, ref);

      const wallById = new Map(stageB.walls.map((w) => [w.id, w]));
      const tpIds = new Set(stageBScore.tp.map((t) => t.id));

      // Junction accuracy
      const multiJunctions = stageB.junctions.filter((j) => j.kind !== "endpoint");
      let genuineJ = 0;
      let falseJ = 0;
      let uncertainJ = 0;
      const matchedRefJ = new Set<number>();
      for (const j of multiJunctions) {
        if (ref.uncertainBoxes.some((bx) => inBox(j.pxPoint, bx))) {
          uncertainJ++;
          continue;
        }
        const allTp = j.wallIds.every((id) => tpIds.has(id));
        const refIdx = ref.refJunctions.findIndex((rj) => Math.hypot(j.pxPoint[0] - rj[0], j.pxPoint[1] - rj[1]) <= ref.tolPx * 1.8);
        if (allTp && refIdx >= 0) {
          genuineJ++;
          matchedRefJ.add(refIdx);
        } else if (allTp) {
          // Interior wall-to-wall connection along a wall (e.g. door jamb or split)
          genuineJ++;
        } else {
          falseJ++;
        }
      }
      const jScored = genuineJ + falseJ;
      const jPrecision = jScored > 0 ? Number((genuineJ / jScored).toFixed(3)) : 0;
      const jRecall = ref.refJunctions.length > 0 ? Number((matchedRefJ.size / ref.refJunctions.length).toFixed(3)) : 0;

      // Snapping accuracy
      let validSnaps = 0;
      let fpSnaps = 0;
      for (const sn of stageB.snapAdjustments) {
        if (tpIds.has(sn.wallId)) validSnaps++;
        else fpSnaps++;
      }

      const dangling = classifyDanglingEndpoints(stageB.junctions, wallById, tpIds, ref);

      // Independent annotated overlay
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <rect width="100%" height="100%" fill="rgba(255,255,255,0.45)"/>
        ${ref.uncertainBoxes.map(([x0, y0, x1, y1]) =>
          `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="rgba(255,235,59,0.18)" stroke="#fbc02d" stroke-width="1.5" stroke-dasharray="6 4"/>`).join("")}
        ${ref.refWalls.map((rw) =>
          `<line x1="${rw.a[0]}" y1="${rw.a[1]}" x2="${rw.b[0]}" y2="${rw.b[1]}" stroke="#2e7d32" stroke-width="5" stroke-opacity="0.32"/>`).join("")}
        ${stageBScore.fnRefs.map((rw) =>
          `<line x1="${rw.a[0]}" y1="${rw.a[1]}" x2="${rw.b[0]}" y2="${rw.b[1]}" stroke="#8e24aa" stroke-width="3" stroke-dasharray="8 4"/>`).join("")}
        ${stageBScore.tp.map((s) =>
          `<line x1="${s.a[0]}" y1="${s.a[1]}" x2="${s.b[0]}" y2="${s.b[1]}" stroke="#0d47a1" stroke-width="2.6"/>`).join("")}
        ${stageBScore.fp.map((s) =>
          `<line x1="${s.a[0]}" y1="${s.a[1]}" x2="${s.b[0]}" y2="${s.b[1]}" stroke="#d32f2f" stroke-width="2.2"/>`).join("")}
        ${stageBScore.uncertain.map((s) =>
          `<line x1="${s.a[0]}" y1="${s.a[1]}" x2="${s.b[0]}" y2="${s.b[1]}" stroke="#f57c00" stroke-width="2" stroke-dasharray="4 3"/>`).join("")}
        ${multiJunctions.map((j) => {
          const allTp = j.wallIds.every((id) => tpIds.has(id));
          return `<circle cx="${j.pxPoint[0]}" cy="${j.pxPoint[1]}" r="4" fill="${allTp ? "#1b5e20" : "#b71c1c"}" stroke="#fff" stroke-width="1"/>`;
        }).join("")}
        ${dangling.items.map((d) =>
          `<circle cx="${d.pt[0]}" cy="${d.pt[1]}" r="2.8" fill="${d.kind === "non_structural_fragment" ? "#ff5252" : "#ff9800"}"/>`).join("")}
      </svg>`;

      const overlayPath = path.join(AUDIT_DIR, `${ref.id}-accuracy-audit-overlay.png`);
      await sharp(ref.file).resize(width, height).composite([{ input: Buffer.from(svg) }]).png().toFile(overlayPath);
      const overlaySha256 = createHash("sha256").update(readFileSync(overlayPath)).digest("hex");

      auditSummary.push({
        id: ref.id,
        dimensions: `${width}x${height}`,
        rawBaseline: {
          totalCandidates: rawScore.totalCandidates,
          tpCount: rawScore.tpCount,
          fpCount: rawScore.fpCount,
          uncertainExcludedCount: rawScore.uncertainExcludedCount,
          fnRefCount: rawScore.fnRefCount,
          precision: rawScore.precision,
          recall: rawScore.recall,
          f1: rawScore.f1,
          fpRate: rawScore.fpRate,
          fnRate: rawScore.fnRate,
          lengthRecall: rawScore.lengthRecall,
        },
        stageAB: {
          totalCandidates: stageBScore.totalCandidates,
          tpCount: stageBScore.tpCount,
          fpCount: stageBScore.fpCount,
          uncertainExcludedCount: stageBScore.uncertainExcludedCount,
          fnRefCount: stageBScore.fnRefCount,
          refCoveredCount: stageBScore.refCoveredCount,
          refTotalCount: stageBScore.refTotalCount,
          precision: stageBScore.precision,
          recall: stageBScore.recall,
          f1: stageBScore.f1,
          fpRate: stageBScore.fpRate,
          fnRate: stageBScore.fnRate,
          lengthRecall: stageBScore.lengthRecall,
          fpByReason: stageBScore.fpByReason,
        },
        junctions: {
          totalMultiJunctions: multiJunctions.length,
          genuineJunctions: genuineJ,
          falseJunctions: falseJ,
          uncertainJunctions: uncertainJ,
          refJunctionsTotal: ref.refJunctions.length,
          refJunctionsMatched: matchedRefJ.size,
          junctionPrecision: jPrecision,
          junctionRecall: jRecall,
        },
        snapping: {
          totalSnaps: stageB.snapAdjustments.length,
          snapsOnTpWalls: validSnaps,
          snapsOnFpWalls: fpSnaps,
          rejectedAmbiguous: stageB.rejectedAmbiguous.length,
        },
        danglingEndpoints: {
          totalDangling: dangling.items.length,
          ...dangling.counts,
        },
        overlayPath,
        overlaySha256,
      });
    }

    writeFileSync(path.join(AUDIT_DIR, "audit-metrics.json"), JSON.stringify(auditSummary, null, 2));
    expect(auditSummary).toHaveLength(4);
  });
});
