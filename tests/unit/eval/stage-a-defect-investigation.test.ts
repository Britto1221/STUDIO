import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processOpenCV } from "@/lib/image-processing/opencv-structural";
import type { Img } from "@/lib/image-processing/ops";
import type { StructuralLine } from "@/lib/image-processing/structural-plan";
import {
  buildWallJunctionGraphStageB,
  filterWallCandidatesStageA,
  filterWallConnectedComponents,
  type Pt,
  type RejectionReason,
  type WallCandidate,
} from "@/lib/image-processing/wall-extraction";

const require = createRequire(import.meta.url);
const OUT_DIR = "test-results/stage-a-defect-investigation";
const OVERLAY_DIR = path.join(OUT_DIR, "overlays");

type Box = [number, number, number, number];
type FpCategory =
  | "furniture_and_cabinetry"
  | "kitchen_counters"
  | "ceiling_coffer_beams"
  | "stair_treads_and_radial"
  | "sheet_borders_and_inset"
  | "dimensions_and_annotations"
  | "dual_plan_dividers"
  | "other";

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

// Identical unmodified reference annotations & uncertain regions from wall-geometry-accuracy-audit.test.ts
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
    fpZones: [{ label: "dimensions_and_annotations", box: [0, 0, 1536, 165] }],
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
    uncertainBoxes: [[428, 360, 535, 470], [730, 210, 775, 275]],
    fpZones: [
      { label: "kitchen_counters", box: [45, 132, 200, 295] },
      { label: "furniture_and_cabinetry", box: [320, 175, 745, 355] },
      { label: "furniture_and_cabinetry", box: [540, 405, 765, 538] },
      { label: "furniture_and_cabinetry", box: [255, 450, 290, 535] },
      { label: "dimensions_and_annotations", box: [0, 0, 842, 120] },
      { label: "dimensions_and_annotations", box: [340, 535, 515, 569] },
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
    uncertainBoxes: [[540, 1185, 815, 1385], [930, 565, 1410, 1250], [0, 1390, 1415, 1493]],
    fpZones: [
      { label: "ceiling_coffer_beams", box: [140, 95, 555, 680] },
      { label: "ceiling_coffer_beams", box: [600, 110, 1140, 540] },
      { label: "ceiling_coffer_beams", box: [140, 755, 555, 1210] },
      { label: "stair_treads_and_radial", box: [590, 1000, 790, 1230] },
      { label: "sheet_borders_and_inset", box: [0, 0, 18, 1493] },
    ],
  },
  {
    id: "ramsey-house",
    file: "tests/fixtures/real-floor-plans/ramsey-house.png",
    tolPx: 12,
    refWalls: [
      { id: "rm-2f-top", a: [108, 134], b: [435, 134], kind: "exterior" },
      { id: "rm-2f-bot", a: [108, 253], b: [347, 253], kind: "exterior" },
      { id: "rm-2f-left", a: [108, 134], b: [108, 253], kind: "exterior" },
      { id: "rm-2f-right", a: [334, 134], b: [334, 253], kind: "exterior" },
      { id: "rm-2f-v1", a: [187, 134], b: [187, 253], kind: "interior" },
      { id: "rm-2f-v2", a: [249, 134], b: [249, 253], kind: "interior" },
      { id: "rm-2f-wing-n", a: [280, 38], b: [415, 38], kind: "exterior" },
      { id: "rm-2f-wing-w", a: [280, 38], b: [280, 134], kind: "exterior" },
      { id: "rm-2f-wing-e", a: [415, 38], b: [415, 134], kind: "exterior" },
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
    uncertainBoxes: [[485, 28, 575, 120], [85, 290, 225, 360], [75, 155, 108, 235], [505, 330, 528, 395]],
    fpZones: [
      { label: "sheet_borders_and_inset", box: [50, 15, 639, 42] },
      { label: "sheet_borders_and_inset", box: [50, 452, 639, 505] },
      { label: "sheet_borders_and_inset", box: [50, 15, 72, 495] },
      { label: "sheet_borders_and_inset", box: [610, 15, 639, 495] },
      { label: "stair_treads_and_radial", box: [190, 138, 248, 195] },
      { label: "stair_treads_and_radial", box: [360, 295, 412, 385] },
      { label: "stair_treads_and_radial", box: [458, 205, 508, 285] },
      { label: "dual_plan_dividers", box: [330, 130, 600, 270] },
      { label: "dimensions_and_annotations", box: [80, 95, 450, 130] },
      { label: "dimensions_and_annotations", box: [80, 255, 510, 288] },
    ],
  },
];

// Connected component index matching filterWallConnectedComponents() logic
type ComponentInfo = { id: number; pixels: number; spanX: number; spanY: number; kept: boolean; touchesRefWalls: string[] };
function mapConnectedComponents(lineArt: Img, refWalls: RefWall[], tolPx: number) {
  const { width, height, data } = lineArt;
  const total = width * height;
  const compIds = new Int32Array(total).fill(-1);
  const queue = new Int32Array(total);
  const minDim = Math.min(width, height);
  const minSpan = Math.max(10, minDim * 0.055);
  const minPx = Math.max(24, Math.round(total * 0.00045));
  const components = new Map<number, ComponentInfo>();
  let nextId = 1;

  for (let start = 0; start < total; start++) {
    if (data[start * 4] >= 128 || compIds[start] !== -1) continue;
    const cid = nextId++;
    let head = 0; let tail = 0;
    queue[tail++] = start;
    compIds[start] = cid;
    let minX = width; let maxX = 0; let minY = height; let maxY = 0;
    while (head < tail) {
      const p = queue[head++];
      const x = p % width; const y = (p - x) / width;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const np = ny * width + nx;
          if (data[np * 4] < 128 && compIds[np] === -1) {
            compIds[np] = cid;
            queue[tail++] = np;
          }
        }
      }
    }
    const spanX = maxX - minX + 1;
    const spanY = maxY - minY + 1;
    const kept = Math.max(spanX, spanY) >= minSpan || tail >= minPx;
    components.set(cid, { id: cid, pixels: tail, spanX, spanY, kept, touchesRefWalls: [] });
  }

  // Record which reference walls touch each component
  for (const rw of refWalls) {
    const len = Math.hypot(rw.b[0] - rw.a[0], rw.b[1] - rw.a[1]);
    const steps = Math.max(8, Math.round(len / 4));
    const seen = new Set<number>();
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(rw.a[0] + (rw.b[0] - rw.a[0]) * t);
      const cy = Math.round(rw.a[1] + (rw.b[1] - rw.a[1]) * t);
      const r = Math.min(8, Math.round(tolPx * 0.4));
      for (let dy = -r; dy <= r; dy += 2) {
        for (let dx = -r; dx <= r; dx += 2) {
          const px = cx + dx; const py = cy + dy;
          if (px >= 0 && px < width && py >= 0 && py < height) {
            const cid = compIds[py * width + px];
            if (cid > 0 && !seen.has(cid)) {
              seen.add(cid);
              components.get(cid)!.touchesRefWalls.push(rw.id);
            }
          }
        }
      }
    }
  }

  const findDominantComponent = (a: Pt, b: Pt): ComponentInfo | null => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = Math.max(6, Math.round(len / 3));
    const counts = new Map<number, number>();
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(a[0] + (b[0] - a[0]) * t);
      const cy = Math.round(a[1] + (b[1] - a[1]) * t);
      for (let off = -2; off <= 2; off++) {
        const px = Math.max(0, Math.min(width - 1, cx + off));
        const py = Math.max(0, Math.min(height - 1, cy));
        const cid = compIds[py * width + px];
        if (cid > 0) counts.set(cid, (counts.get(cid) ?? 0) + 1);
      }
    }
    let bestCid = -1; let bestCount = 0;
    for (const [cid, c] of counts) {
      if (c > bestCount) { bestCid = cid; bestCount = c; }
    }
    return bestCid > 0 ? (components.get(bestCid) ?? null) : null;
  };

  return { components, findDominantComponent };
}

function pointToSegDist(p: Pt, a: Pt, b: Pt): { dist: number; t: number } {
  const dx = b[0] - a[0]; const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return { dist: Math.hypot(p[0] - a[0], p[1] - a[1]), t: 0 };
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return { dist: Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)), t };
}
function angleDiffDeg(a1: Pt, b1: Pt, a2: Pt, b2: Pt): number {
  let diff = Math.abs((Math.atan2(b1[1] - a1[1], b1[0] - a1[0]) - Math.atan2(b2[1] - a2[1], b2[0] - a2[0])) * (180 / Math.PI)) % 180;
  if (diff > 90) diff = 180 - diff;
  return diff;
}
function inBox(p: Pt, box: Box): boolean { return p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3]; }
function segInBox(a: Pt, b: Pt, box: Box): boolean {
  const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return inBox(mid, box) || (inBox(a, box) && inBox(b, box));
}
function matchSegmentToRefs(a: Pt, b: Pt, refWalls: RefWall[], tolPx: number): { wall: RefWall; midDispPx: number } | null {
  let best: { wall: RefWall; midDispPx: number } | null = null;
  for (const rw of refWalls) {
    if (angleDiffDeg(a, b, rw.a, rw.b) > 14) continue;
    const d1 = pointToSegDist(a, rw.a, rw.b);
    const d2 = pointToSegDist(b, rw.a, rw.b);
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const dm = pointToSegDist(mid, rw.a, rw.b);
    if (dm.dist <= tolPx && (d1.dist <= tolPx * 1.4 || d2.dist <= tolPx * 1.4)) {
      if (Math.abs(d1.t - d2.t) > 0.05 && (!best || dm.dist < best.midDispPx)) best = { wall: rw, midDispPx: dm.dist };
    }
  }
  return best;
}

type StageAExpCfg = {
  id: string;
  label: string;
  a1: boolean; // component + too_short + inkSupport < 0.42
  a2: boolean; // sheet_border
  a3: boolean; // stair_tread_cluster
  a4: boolean; // isolated_non_structural_stroke
  runFrozenStageB: boolean;
};

const STAGE_A_EXPS: StageAExpCfg[] = [
  { id: "SA-0", label: "Raw Hough baseline", a1: false, a2: false, a3: false, a4: false, runFrozenStageB: false },
  { id: "SA-1", label: "A1 only (component + inkSupport)", a1: true, a2: false, a3: false, a4: false, runFrozenStageB: false },
  { id: "SA-2", label: "A2 only (sheet_border)", a1: false, a2: true, a3: false, a4: false, runFrozenStageB: false },
  { id: "SA-3", label: "A3 only (stair_tread_cluster)", a1: false, a2: false, a3: true, a4: false, runFrozenStageB: false },
  { id: "SA-4", label: "A4 only (unpaired_stroke)", a1: false, a2: false, a3: false, a4: true, runFrozenStageB: false },
  { id: "SA-5", label: "Full Stage A (no Stage B)", a1: true, a2: true, a3: true, a4: true, runFrozenStageB: false },
  { id: "SA-1B", label: "A1 only + Frozen Stage B", a1: true, a2: false, a3: false, a4: false, runFrozenStageB: true },
  { id: "SA-noA3B", label: "Stage A (w/o A3 stair) + Frozen Stage B", a1: true, a2: true, a3: false, a4: true, runFrozenStageB: true },
  { id: "SA-noA4B", label: "Stage A (w/o A4 unpaired) + Frozen Stage B", a1: true, a2: true, a3: true, a4: false, runFrozenStageB: true },
  { id: "SA-6", label: "Frozen Corrected Stage A + Stage B", a1: true, a2: true, a3: true, a4: true, runFrozenStageB: true },
];

function runParameterizedStageA(rawLines: StructuralLine[], lineArt: Img, cfg: StageAExpCfg): { retained: WallCandidate[]; rejections: Record<RejectionReason, number> } {
  const { width, height } = lineArt;
  const minDim = Math.min(width, height);
  const { cleanMask } = filterWallConnectedComponents(lineArt);
  const items = rawLines.map((line, idx) => {
    const x1 = line.from[0] * (width - 1); const y1 = line.from[1] * (height - 1);
    const x2 = line.to[0] * (width - 1); const y2 = line.to[1] * (height - 1);
    const lenPx = Math.hypot(x2 - x1, y2 - y1);
    const ux = lenPx > 1e-6 ? (x2 - x1) / lenPx : 1;
    const uy = lenPx > 1e-6 ? (y2 - y1) / lenPx : 0;
    // Exact strip ink support
    const steps = Math.max(8, Math.min(120, Math.round(lenPx / 2)));
    let hits = 0;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = x1 + (x2 - x1) * t; const cy = y1 + (y2 - y1) * t;
      let found = false;
      for (let off = -2; off <= 2; off++) {
        const px = Math.round(cx - uy * off); const py = Math.round(cy + ux * off);
        if (px >= 0 && px < width && py >= 0 && py < height && cleanMask[py * width + px] === 1) { found = true; break; }
      }
      if (found) hits++;
    }
    const inkSupport = lenPx < 1 ? 0 : hits / (steps + 1);
    const mx = (x1 + x2) / 2 / width; const my = (y1 + y2) / 2 / height;
    const dx = Math.abs(x2 - x1) / width; const dy = Math.abs(y2 - y1) / height;
    const isBorder = ((my < 0.018 || my > 0.965) && dx > 0.35 && dy < 0.02) || ((mx < 0.018 || mx > 0.982) && dy > 0.35 && dx < 0.02);
    let rejectionReason: RejectionReason | undefined;
    if (cfg.a1 && lenPx < Math.max(18, minDim * 0.035)) rejectionReason = "too_short";
    else if (cfg.a2 && isBorder) rejectionReason = "sheet_border";
    else if (cfg.a1 && inkSupport < 0.42) rejectionReason = inkSupport < 0.2 ? "isolated_glyph_or_furniture" : "low_wall_ink_support";
    return { idx, from: line.from, to: line.to, pxFrom: [x1, y1] as Pt, pxTo: [x2, y2] as Pt, lenPx, ux, uy, angleRad: Math.atan2(y2 - y1, x2 - x1), inkSupport, rejectionReason };
  });

  const cosTol = Math.cos((3.5 * Math.PI) / 180);
  if (cfg.a3) {
    const treadMaxGap = minDim * 0.024;
    const used = new Set<number>();
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (a.rejectionReason || used.has(i) || a.lenPx > minDim * 0.28) continue;
      const group = [i]; const perps = [0];
      for (let j = 0; j < items.length; j++) {
        if (i === j || items[j].rejectionReason) continue;
        const b = items[j];
        if (Math.abs(a.lenPx - b.lenPx) > Math.max(14, a.lenPx * 0.3) || Math.abs(a.ux * b.ux + a.uy * b.uy) < cosTol) continue;
        const dx1 = b.pxFrom[0] - a.pxFrom[0]; const dy1 = b.pxFrom[1] - a.pxFrom[1];
        const dx2 = b.pxTo[0] - a.pxFrom[0]; const dy2 = b.pxTo[1] - a.pxFrom[1];
        const perp = (-a.uy * dx1 + a.ux * dy1 + (-a.uy * dx2 + a.ux * dy2)) / 2;
        const t1 = a.ux * dx1 + a.uy * dy1; const t2 = a.ux * dx2 + a.uy * dy2;
        const ov = Math.min(a.lenPx, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2));
        if (ov >= Math.min(a.lenPx, b.lenPx) * 0.65 && Math.abs(perp) <= treadMaxGap * 5) { group.push(j); perps.push(perp); }
      }
      if (group.length >= 4) {
        perps.sort((x, y) => x - y);
        const sp = perps.slice(1).map((v, k) => v - perps[k]).filter((s) => s >= 2.5);
        if (sp.length >= 3 && Math.max(...sp) <= treadMaxGap) for (const id of group) used.add(id);
      }
    }
    for (const id of used) items[id].rejectionReason = "stair_tread_cluster";
  }

  const minWallGap = Math.max(2.5, minDim * 0.004); const maxWallGap = minDim * 0.036;
  const pairedGap = new Map<number, number>();
  for (let i = 0; i < items.length; i++) {
    const a = items[i]; if (a.rejectionReason) continue;
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j]; if (b.rejectionReason || Math.abs(a.ux * b.ux + a.uy * b.uy) < cosTol) continue;
      const dx1 = b.pxFrom[0] - a.pxFrom[0]; const dy1 = b.pxFrom[1] - a.pxFrom[1];
      const dx2 = b.pxTo[0] - a.pxFrom[0]; const dy2 = b.pxTo[1] - a.pxFrom[1];
      const perp1 = -a.uy * dx1 + a.ux * dy1; const perp2 = -a.uy * dx2 + a.ux * dy2;
      if (Math.sign(perp1) !== Math.sign(perp2) && Math.abs(perp1 - perp2) > 3) continue;
      const gap = (Math.abs(perp1) + Math.abs(perp2)) / 2;
      if (gap < minWallGap || gap > maxWallGap) continue;
      const t1 = a.ux * dx1 + a.uy * dy1; const t2 = a.ux * dx2 + a.uy * dy2;
      const ov = Math.min(a.lenPx, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2));
      if (ov < Math.min(a.lenPx, b.lenPx) * 0.45) continue;
      const pa = pairedGap.get(i); if (pa === undefined || gap < pa) pairedGap.set(i, gap);
      const pb = pairedGap.get(j); if (pb === undefined || gap < pb) pairedGap.set(j, gap);
    }
  }
  if (cfg.a4) {
    const minUnpaired = Math.max(24, minDim * 0.1);
    for (const item of items) {
      if (!item.rejectionReason && !pairedGap.has(item.idx) && item.lenPx < minUnpaired) {
        item.rejectionReason = "isolated_non_structural_stroke";
      }
    }
  }

  const rejections: Record<RejectionReason, number> = {
    too_short: 0, isolated_glyph_or_furniture: 0, sheet_border: 0, stair_tread_cluster: 0, low_wall_ink_support: 0, isolated_non_structural_stroke: 0,
  };
  const retained: WallCandidate[] = [];
  for (const item of items) {
    if (item.rejectionReason) { rejections[item.rejectionReason]++; continue; }
    const isPaired = pairedGap.has(item.idx); const est = pairedGap.get(item.idx) ?? null;
    retained.push({
      id: `wall-cand-${item.idx}`, from: item.from, to: item.to, pxFrom: item.pxFrom, pxTo: item.pxTo,
      lengthPx: item.lenPx, angleRad: item.angleRad, inkSupport: Number(item.inkSupport.toFixed(3)),
      isPaired, estimatedThicknessPx: est !== null ? Number(est.toFixed(2)) : null,
      confidence: isPaired && item.inkSupport >= 0.72 ? "high" : isPaired || item.lenPx >= minDim * 0.16 ? "medium" : "low",
      provenance: isPaired ? "verified" : "inferred", status: "retained",
    });
  }
  return { retained, rejections };
}

function scoreSegs(segs: { id: string; a: Pt; b: Pt }[], junctions: ReturnType<typeof buildWallJunctionGraphStageB>["junctions"] | null, ref: RefFixture) {
  const tp: { id: string; refId: string; dispPx: number }[] = [];
  const fp: { id: string; a: Pt; b: Pt; cat: FpCategory }[] = [];
  const covered = new Map<string, [number, number][]>();
  let uncertain = 0;

  for (const s of segs) {
    const m = matchSegmentToRefs(s.a, s.b, ref.refWalls, ref.tolPx);
    if (m) {
      tp.push({ id: s.id, refId: m.wall.id, dispPx: m.midDispPx });
      const t1 = pointToSegDist(s.a, m.wall.a, m.wall.b).t;
      const t2 = pointToSegDist(s.b, m.wall.a, m.wall.b).t;
      const arr = covered.get(m.wall.id) ?? [];
      arr.push([Math.min(t1, t2), Math.max(t1, t2)]);
      covered.set(m.wall.id, arr);
    } else if (ref.uncertainBoxes.some((bx) => segInBox(s.a, s.b, bx))) {
      uncertain++;
    } else {
      const z = ref.fpZones.find((fz) => segInBox(s.a, s.b, fz.box));
      fp.push({ id: s.id, a: s.a, b: s.b, cat: z ? z.label : "other" });
    }
  }

  const missedRefWalls: string[] = [];
  for (const rw of ref.refWalls) {
    const ivs = (covered.get(rw.id) ?? []).sort((x, y) => x[0] - y[0]);
    let cov = 0; let lo = -1; let hi = -1;
    for (const [a, b] of ivs) {
      if (a > hi) { if (hi > lo) cov += hi - lo; lo = a; hi = b; } else hi = Math.max(hi, b);
    }
    if (hi > lo) cov += hi - lo;
    if (cov < 0.45) missedRefWalls.push(rw.id);
  }

  const scored = tp.length + fp.length;
  const precision = scored > 0 ? tp.length / scored : 0;
  const recall = ref.refWalls.length > 0 ? (ref.refWalls.length - missedRefWalls.length) / ref.refWalls.length : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const fpByCat: Record<FpCategory, number> = {
    furniture_and_cabinetry: 0, kitchen_counters: 0, ceiling_coffer_beams: 0, stair_treads_and_radial: 0,
    sheet_borders_and_inset: 0, dimensions_and_annotations: 0, dual_plan_dividers: 0, other: 0,
  };
  for (const f of fp) fpByCat[f.cat]++;

  let jPrec: number | null = null; let jRec: number | null = null;
  if (junctions) {
    const tpIds = new Set(tp.map((t) => t.id));
    let g = 0; let bad = 0; const matchedJ = new Set<number>();
    for (const j of junctions) {
      if (j.kind === "endpoint" || ref.uncertainBoxes.some((bx) => inBox(j.pxPoint, bx))) continue;
      if (j.wallIds.every((id) => tpIds.has(id))) {
        g++;
        const rIdx = ref.refJunctions.findIndex((rj) => Math.hypot(j.pxPoint[0] - rj[0], j.pxPoint[1] - rj[1]) <= ref.tolPx * 1.8);
        if (rIdx >= 0) matchedJ.add(rIdx);
      } else bad++;
    }
    jPrec = g + bad > 0 ? Number((g / (g + bad)).toFixed(3)) : 0;
    jRec = ref.refJunctions.length > 0 ? Number((matchedJ.size / ref.refJunctions.length).toFixed(3)) : 0;
  }

  return {
    outputCount: segs.length, tp: tp.length, fp: fp.length, uncertainExcluded: uncertain, fn: missedRefWalls.length,
    precision: Number(precision.toFixed(3)), recall: Number(recall.toFixed(3)), f1: Number(f1.toFixed(3)),
    junctionPrecision: jPrec, junctionRecall: jRec,
    meanDispPx: tp.length ? Number((tp.reduce((s, x) => s + x.dispPx, 0) / tp.length).toFixed(2)) : 0,
    missedRefWalls, fpByCat,
  };
}

async function loadOpenCv() {
  const patch = require(path.resolve("src/lib/image-processing/opencv-browser-loader.cjs")) as (s: string) => string;
  const source = patch(readFileSync(require.resolve("@techstark/opencv-js"), "utf8"));
  const scope: Record<string, unknown> = { cv: undefined, importScripts() {}, atob, clearTimeout, setTimeout, console, performance };
  runInNewContext(`globalThis.self = globalThis; globalThis.location = { href: "https://example.test/worker.js" };\n${source}`, scope, { contextCodeGeneration: { strings: false, wasm: true } });
  const cv = scope.cv as Parameters<typeof processOpenCV>[0] & { then(cb: () => void): void };
  await new Promise<void>((resolve) => cv.then(() => resolve()));
  return { cv };
}

describe("Stage A False-Positive & Connectivity Defect Investigation", () => {
  it("traces candidates from Raw Hough -> Stage A -> B1a/B1b -> Junctions and runs controlled Stage A experiments", async () => {
    mkdirSync(OVERLAY_DIR, { recursive: true });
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

    const expResults: Record<string, unknown>[] = [];
    const candidateTraces: Record<string, unknown>[] = [];
    const overlayHashes: Record<string, string> = {};

    for (const ref of FIXTURE_REFS) {
      const decoded = await sharp(ref.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const { width, height } = decoded.info;
      const rgba = new Uint8ClampedArray(decoded.data);
      const { outputs } = processOpenCV(cv, { width, height, data: rgba }, ["line_art", "edge_map", "straight_lines"]);
      const lineArt = outputs.find((o) => o.role === "line_art")!.image;

      const src = cvAny.matFromImageData({ width, height, data: rgba });
      const gray = new cvAny.Mat(); const blurred = new cvAny.Mat(); const edges = new cvAny.Mat(); const detected = new cvAny.Mat();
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

      // 1. Controlled Stage A experiments
      const prodA = filterWallCandidatesStageA(rawLines, lineArt);
      const prodB = buildWallJunctionGraphStageB(prodA.retainedWalls, width, height);

      for (const cfg of STAGE_A_EXPS) {
        if (cfg.id === "SA-6") {
          const metrics = scoreSegs(prodB.walls.map((w) => ({ id: w.id, a: w.pxFrom, b: w.pxTo })), prodB.junctions, ref);
          expResults.push({ experimentId: cfg.id, label: cfg.label, fixtureId: ref.id, rejections: prodA.metrics.rejectionBreakdown, ...metrics });
        } else {
          const { retained, rejections } = runParameterizedStageA(rawLines, lineArt, cfg);
          if (cfg.runFrozenStageB) {
            const b = buildWallJunctionGraphStageB(retained, width, height);
            const metrics = scoreSegs(b.walls.map((w) => ({ id: w.id, a: w.pxFrom, b: w.pxTo })), b.junctions, ref);
            expResults.push({ experimentId: cfg.id, label: cfg.label, fixtureId: ref.id, rejections, ...metrics });
          } else {
            const metrics = scoreSegs(retained.map((c) => ({ id: c.id, a: c.pxFrom, b: c.pxTo })), null, ref);
            expResults.push({ experimentId: cfg.id, label: cfg.label, fixtureId: ref.id, rejections, ...metrics });
          }
        }
      }

      // 2. Full Candidate-Level Pipeline Trace with Connected-Component Connectivity
      const { findDominantComponent } = mapConnectedComponents(lineArt, ref.refWalls, ref.tolPx);
      const candToEdge = new Map<string, (typeof prodB.walls)[number]>();
      for (const w of prodB.walls) {
        for (const cid of w.mergedFromIds) candToEdge.set(cid, w);
      }

      const traced = prodA.allCandidates.map((c) => {
        const comp = findDominantComponent(c.pxFrom, c.pxTo);
        const refMatch = matchSegmentToRefs(c.pxFrom, c.pxTo, ref.refWalls, ref.tolPx);
        const stageBEdge = candToEdge.get(c.id) ?? null;
        const jList = stageBEdge ? prodB.junctions.filter((j) => j.wallIds.includes(stageBEdge.id)) : [];
        const edgeRef = stageBEdge ? matchSegmentToRefs(stageBEdge.pxFrom, stageBEdge.pxTo, ref.refWalls, ref.tolPx) : null;
        const edgeUncertain = stageBEdge ? ref.uncertainBoxes.some((bx) => segInBox(stageBEdge.pxFrom, stageBEdge.pxTo, bx)) : false;
        const edgeFpCat = stageBEdge && !edgeRef && !edgeUncertain
          ? (ref.fpZones.find((z) => segInBox(stageBEdge.pxFrom, stageBEdge.pxTo, z.box))?.label ?? "other")
          : null;
        const rawFpCat = !refMatch && !ref.uncertainBoxes.some((bx) => segInBox(c.pxFrom, c.pxTo, bx))
          ? (ref.fpZones.find((z) => segInBox(c.pxFrom, c.pxTo, z.box))?.label ?? "other")
          : null;

        return {
          fixtureId: ref.id,
          originalCandidateId: c.id,
          sourceCoordinates: { pxFrom: c.pxFrom.map((v) => Math.round(v)), pxTo: c.pxTo.map((v) => Math.round(v)) },
          lengthPx: Number(c.lengthPx.toFixed(1)),
          angleDeg: Number((c.angleRad * (180 / Math.PI)).toFixed(1)),
          inkSupport: c.inkSupport,
          componentConnectivity: comp
            ? { componentId: comp.id, pixels: comp.pixels, span: [comp.spanX, comp.spanY], keptByComponentFilter: comp.kept, sharesComponentWithRefWall: comp.touchesRefWalls.length > 0, sharedRefWallCount: comp.touchesRefWalls.length }
            : null,
          stageADecision: { status: c.status, rejectionReason: c.rejectionReason ?? null, isPaired: c.isPaired, estimatedThicknessPx: c.estimatedThicknessPx, confidence: c.confidence },
          stageB: stageBEdge
            ? { wallId: stageBEdge.id, mergedCount: stageBEdge.mergedFromIds.length, pxFrom: stageBEdge.pxFrom, pxTo: stageBEdge.pxTo, junctionKinds: jList.map((j) => j.kind), finalClass: edgeRef ? "TP" : edgeUncertain ? "Uncertain" : "FP", fpCategory: edgeFpCat, refWallId: edgeRef?.wall.id ?? null }
            : null,
          rawRefCorrespondence: refMatch?.wall.id ?? null,
          rawFpCategory: rawFpCat,
        };
      });

      // Summary stats for shared-component FP trap + rejected TP candidates
      const retainedFpsSharingWallComp = traced.filter((t) => t.stageB?.finalClass === "FP" && t.componentConnectivity?.sharesComponentWithRefWall);
      const rejectedTpCandidates = traced.filter((t) => t.stageADecision.status === "rejected" && t.rawRefCorrespondence !== null);
      candidateTraces.push({
        fixtureId: ref.id,
        totalRaw: traced.length,
        retainedFpCount: traced.filter((t) => t.stageB?.finalClass === "FP").length,
        retainedFpsSharingWallComponent: retainedFpsSharingWallComp.length,
        rejectedTpCount: rejectedTpCandidates.length,
        sampleTraces: {
          sharedComponentFps: retainedFpsSharingWallComp.slice(0, 12),
          cofferOrBorderOrCounterFps: traced.filter((t) => t.stageB?.finalClass === "FP").slice(0, 15),
          rejectedTps: rejectedTpCandidates.slice(0, 15),
        },
      });

      // Visual overlay highlighting Stage A FP categories + Stage A rejected TP lines
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <rect width="100%" height="100%" fill="rgba(255,255,255,0.45)"/>
        ${ref.refWalls.map((rw) => `<line x1="${rw.a[0]}" y1="${rw.a[1]}" x2="${rw.b[0]}" y2="${rw.b[1]}" stroke="#2e7d32" stroke-width="4" stroke-opacity="0.28"/>`).join("")}
        ${rejectedTpCandidates.map((t) => `<line x1="${t.sourceCoordinates.pxFrom[0]}" y1="${t.sourceCoordinates.pxFrom[1]}" x2="${t.sourceCoordinates.pxTo[0]}" y2="${t.sourceCoordinates.pxTo[1]}" stroke="#8e24aa" stroke-width="2.5" stroke-dasharray="5 3"/>`).join("")}
        ${prodB.walls.map((w) => {
          const m = matchSegmentToRefs(w.pxFrom, w.pxTo, ref.refWalls, ref.tolPx);
          const unc = ref.uncertainBoxes.some((bx) => segInBox(w.pxFrom, w.pxTo, bx));
          const col = m ? "#0d47a1" : unc ? "#f57c00" : "#d32f2f";
          return `<line x1="${w.pxFrom[0]}" y1="${w.pxFrom[1]}" x2="${w.pxTo[0]}" y2="${w.pxTo[1]}" stroke="${col}" stroke-width="${m ? 2.4 : 2.2}"/>`;
        }).join("")}
      </svg>`;
      const ovPath = path.join(OVERLAY_DIR, `${ref.id}-stage-a-defects.png`);
      await sharp(ref.file).resize(width, height).composite([{ input: Buffer.from(svg) }]).png().toFile(ovPath);
      overlayHashes[ovPath] = createHash("sha256").update(readFileSync(ovPath)).digest("hex").toUpperCase();
    }

    writeFileSync(path.join(OUT_DIR, "stage-a-experiments.json"), JSON.stringify(expResults, null, 2));
    writeFileSync(path.join(OUT_DIR, "candidate-traces-summary.json"), JSON.stringify(candidateTraces, null, 2));
    writeFileSync(path.join(OUT_DIR, "overlay-hashes.json"), JSON.stringify(overlayHashes, null, 2));
    expect(expResults).toHaveLength(FIXTURE_REFS.length * STAGE_A_EXPS.length);
  }, 30_000);
});
