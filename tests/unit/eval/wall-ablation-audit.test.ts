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
  type AmbiguousJunctionRejection,
  type JunctionKind,
  type Pt,
  type RejectionReason,
  type SnapAdjustment,
  type SnappedWallEdge,
  type WallCandidate,
  type WallGraphResult,
  type WallJunction,
} from "@/lib/image-processing/wall-extraction";

const require = createRequire(import.meta.url);
const ABLATION_DIR = "test-results/wall-ablation-audit";
const EXP_DIR = path.join(ABLATION_DIR, "experiments");
const OVERLAY_DIR = path.join(ABLATION_DIR, "overlays");

type Box = [number, number, number, number];
type FpBucket =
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
  fpZones: { label: FpBucket; box: Box }[];
};

// Exact same reference annotations and uncertain exclusions established in wall-geometry-accuracy-audit.test.ts,
// with finer FP bucket labels for the ablation FP breakdown.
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
    uncertainBoxes: [
      [428, 360, 535, 470],
      [730, 210, 775, 275],
    ],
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
    uncertainBoxes: [
      [540, 1185, 815, 1385],
      [930, 565, 1410, 1250],
      [0, 1390, 1415, 1493],
    ],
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
    uncertainBoxes: [
      [485, 28, 575, 120],
      [85, 290, 225, 360],
      [75, 155, 108, 235],
      [505, 330, 528, 395],
    ],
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

type AblationConfig = {
  id: string;
  label: string;
  stage: "A" | "B" | "A+B" | "Interaction";
  // Stage A toggles
  useTextDimFilter: boolean; // filterWallConnectedComponents + too_short + inkSupport < 0.42
  useBorderFilter: boolean;
  useStairFilter: boolean;
  useUnpairedFurnitureFilter: boolean; // pairedGap + len < minUnpairedLenPx
  // Stage B toggles
  runStageB: boolean;
  mergeMode: "none" | "double_line_only" | "collinear_only" | "full";
  useCornerSnap: boolean;
  useTSnap: boolean;
  buildJunctions: boolean;
};

const EXPERIMENTS: AblationConfig[] = [
  { id: "EXP-01", label: "Raw Hough baseline", stage: "A", useTextDimFilter: false, useBorderFilter: false, useStairFilter: false, useUnpairedFurnitureFilter: false, runStageB: false, mergeMode: "none", useCornerSnap: false, useTSnap: false, buildJunctions: false },
  { id: "EXP-02", label: "Stage A: Text/dim component & ink filter only", stage: "A", useTextDimFilter: true, useBorderFilter: false, useStairFilter: false, useUnpairedFurnitureFilter: false, runStageB: false, mergeMode: "none", useCornerSnap: false, useTSnap: false, buildJunctions: false },
  { id: "EXP-03", label: "Stage A: Furniture/unpaired-stroke filter only", stage: "A", useTextDimFilter: false, useBorderFilter: false, useStairFilter: false, useUnpairedFurnitureFilter: true, runStageB: false, mergeMode: "none", useCornerSnap: false, useTSnap: false, buildJunctions: false },
  { id: "EXP-04", label: "Stage A: Sheet border filter only", stage: "A", useTextDimFilter: false, useBorderFilter: true, useStairFilter: false, useUnpairedFurnitureFilter: false, runStageB: false, mergeMode: "none", useCornerSnap: false, useTSnap: false, buildJunctions: false },
  { id: "EXP-05", label: "Stage A: Stair-tread cluster filter only", stage: "A", useTextDimFilter: false, useBorderFilter: false, useStairFilter: true, useUnpairedFurnitureFilter: false, runStageB: false, mergeMode: "none", useCornerSnap: false, useTSnap: false, buildJunctions: false },
  { id: "EXP-06", label: "Stage A: All Stage A filters combined (no Stage B)", stage: "A", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: true, runStageB: false, mergeMode: "none", useCornerSnap: false, useTSnap: false, buildJunctions: false },
  { id: "EXP-07", label: "Stage B: Double-line pairing/merging only (on Stage A)", stage: "B", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: true, runStageB: true, mergeMode: "double_line_only", useCornerSnap: false, useTSnap: false, buildJunctions: true },
  { id: "EXP-08", label: "Stage B: Collinear merging only (on Stage A)", stage: "B", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: true, runStageB: true, mergeMode: "collinear_only", useCornerSnap: false, useTSnap: false, buildJunctions: true },
  { id: "EXP-09", label: "Stage B: Endpoint snapping only (no merging)", stage: "B", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: true, runStageB: true, mergeMode: "none", useCornerSnap: true, useTSnap: true, buildJunctions: true },
  { id: "EXP-10", label: "Stage B: Full merge + Junction graph without snapping", stage: "B", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: true, runStageB: true, mergeMode: "full", useCornerSnap: false, useTSnap: false, buildJunctions: true },
  { id: "EXP-11a", label: "Stage B: Full merge + Corner snap only", stage: "B", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: true, runStageB: true, mergeMode: "full", useCornerSnap: true, useTSnap: false, buildJunctions: true },
  { id: "EXP-11b", label: "Stage B: Full merge + T-junction snap only", stage: "B", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: true, runStageB: true, mergeMode: "full", useCornerSnap: false, useTSnap: true, buildJunctions: true },
  { id: "EXP-12", label: "Full existing Stage A + Stage B pipeline", stage: "A+B", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: true, runStageB: true, mergeMode: "full", useCornerSnap: true, useTSnap: true, buildJunctions: true },
  { id: "EXP-13", label: "Interaction: Raw Hough + Full Stage B (no Stage A)", stage: "Interaction", useTextDimFilter: false, useBorderFilter: false, useStairFilter: false, useUnpairedFurnitureFilter: false, runStageB: true, mergeMode: "full", useCornerSnap: true, useTSnap: true, buildJunctions: true },
  { id: "EXP-14", label: "Interaction: Stage A minus unpaired-stroke filter + Full Stage B", stage: "Interaction", useTextDimFilter: true, useBorderFilter: true, useStairFilter: true, useUnpairedFurnitureFilter: false, runStageB: true, mergeMode: "full", useCornerSnap: true, useTSnap: true, buildJunctions: true },
];

// --- Exact mirror of src/lib/image-processing/wall-extraction.ts parameterized by AblationConfig ---
function sampleStripInkSupport(mask: Uint8Array, width: number, height: number, x1: number, y1: number, x2: number, y2: number): number {
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 1) return 0;
  const steps = Math.max(8, Math.min(120, Math.round(len / 2)));
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  const nx = -uy;
  const ny = ux;
  let hits = 0;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const cx = x1 + (x2 - x1) * t;
    const cy = y1 + (y2 - y1) * t;
    let found = false;
    for (let off = -2; off <= 2; off++) {
      const px = Math.round(cx + nx * off);
      const py = Math.round(cy + ny * off);
      if (px >= 0 && px < width && py >= 0 && py < height && mask[py * width + px] === 1) {
        found = true;
        break;
      }
    }
    if (found) hits++;
  }
  return hits / (steps + 1);
}

function isSheetBorderSegment(x1: number, y1: number, x2: number, y2: number, width: number, height: number): boolean {
  const mx = (x1 + x2) / 2 / width;
  const my = (y1 + y2) / 2 / height;
  const dx = Math.abs(x2 - x1) / width;
  const dy = Math.abs(y2 - y1) / height;
  const nearHorizontalBorder = (my < 0.018 || my > 0.965) && dx > 0.35 && dy < 0.02;
  const nearVerticalBorder = (mx < 0.018 || mx > 0.982) && dy > 0.35 && dx < 0.02;
  return nearHorizontalBorder || nearVerticalBorder;
}

function runAblatedStageA(rawLines: StructuralLine[], lineArt: Img, cfg: AblationConfig): WallCandidate[] {
  const { width, height } = lineArt;
  const minDim = Math.min(width, height);
  const { cleanMask } = filterWallConnectedComponents(lineArt);

  const items = rawLines.map((line, idx) => {
    const x1 = line.from[0] * (width - 1);
    const y1 = line.from[1] * (height - 1);
    const x2 = line.to[0] * (width - 1);
    const y2 = line.to[1] * (height - 1);
    const lenPx = Math.hypot(x2 - x1, y2 - y1);
    const ux = lenPx > 1e-6 ? (x2 - x1) / lenPx : 1;
    const uy = lenPx > 1e-6 ? (y2 - y1) / lenPx : 0;
    const angleRad = Math.atan2(y2 - y1, x2 - x1);
    const inkSupport = sampleStripInkSupport(cleanMask, width, height, x1, y1, x2, y2);
    let rejectionReason: RejectionReason | undefined;

    if (cfg.useTextDimFilter && lenPx < Math.max(18, minDim * 0.035)) {
      rejectionReason = "too_short";
    } else if (cfg.useBorderFilter && isSheetBorderSegment(x1, y1, x2, y2, width, height)) {
      rejectionReason = "sheet_border";
    } else if (cfg.useTextDimFilter && inkSupport < 0.42) {
      rejectionReason = inkSupport < 0.2 ? "isolated_glyph_or_furniture" : "low_wall_ink_support";
    }
    return { idx, from: line.from, to: line.to, pxFrom: [x1, y1] as Pt, pxTo: [x2, y2] as Pt, lenPx, ux, uy, angleRad, inkSupport, rejectionReason };
  });

  const cosTol = Math.cos((3.5 * Math.PI) / 180);
  if (cfg.useStairFilter) {
    const treadMaxGap = minDim * 0.024;
    const usedInCluster = new Set<number>();
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (a.rejectionReason || usedInCluster.has(i) || a.lenPx > minDim * 0.28) continue;
      const group = [i];
      const perps: number[] = [0];
      for (let j = 0; j < items.length; j++) {
        if (i === j || items[j].rejectionReason) continue;
        const b = items[j];
        if (Math.abs(a.lenPx - b.lenPx) > Math.max(14, a.lenPx * 0.3)) continue;
        if (Math.abs(a.ux * b.ux + a.uy * b.uy) < cosTol) continue;
        const dx1 = b.pxFrom[0] - a.pxFrom[0]; const dy1 = b.pxFrom[1] - a.pxFrom[1];
        const dx2 = b.pxTo[0] - a.pxFrom[0]; const dy2 = b.pxTo[1] - a.pxFrom[1];
        const perp = (-a.uy * dx1 + a.ux * dy1 + (-a.uy * dx2 + a.ux * dy2)) / 2;
        const t1 = a.ux * dx1 + a.uy * dy1; const t2 = a.ux * dx2 + a.uy * dy2;
        const ov = Math.min(a.lenPx, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2));
        if (ov >= Math.min(a.lenPx, b.lenPx) * 0.65 && Math.abs(perp) <= treadMaxGap * 5) {
          group.push(j); perps.push(perp);
        }
      }
      if (group.length >= 4) {
        perps.sort((x, y) => x - y);
        const spacings = perps.slice(1).map((v, k) => v - perps[k]).filter((s) => s >= 2.5);
        if (spacings.length >= 3 && Math.max(...spacings) <= treadMaxGap) {
          for (const id of group) usedInCluster.add(id);
        }
      }
    }
    for (const id of usedInCluster) items[id].rejectionReason = "stair_tread_cluster";
  }

  const minWallGap = Math.max(2.5, minDim * 0.004);
  const maxWallGap = minDim * 0.036;
  const pairedGap = new Map<number, number>();
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (a.rejectionReason) continue;
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (b.rejectionReason) continue;
      if (Math.abs(a.ux * b.ux + a.uy * b.uy) < cosTol) continue;
      const dx1 = b.pxFrom[0] - a.pxFrom[0]; const dy1 = b.pxFrom[1] - a.pxFrom[1];
      const dx2 = b.pxTo[0] - a.pxFrom[0]; const dy2 = b.pxTo[1] - a.pxFrom[1];
      const perp1 = -a.uy * dx1 + a.ux * dy1;
      const perp2 = -a.uy * dx2 + a.ux * dy2;
      if (Math.sign(perp1) !== Math.sign(perp2) && Math.abs(perp1 - perp2) > 3) continue;
      const gap = (Math.abs(perp1) + Math.abs(perp2)) / 2;
      if (gap < minWallGap || gap > maxWallGap) continue;
      const t1 = a.ux * dx1 + a.uy * dy1; const t2 = a.ux * dx2 + a.uy * dy2;
      const ov = Math.min(a.lenPx, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2));
      if (ov < Math.min(a.lenPx, b.lenPx) * 0.45) continue;
      const prevA = pairedGap.get(i); if (prevA === undefined || gap < prevA) pairedGap.set(i, gap);
      const prevB = pairedGap.get(j); if (prevB === undefined || gap < prevB) pairedGap.set(j, gap);
    }
  }

  if (cfg.useUnpairedFurnitureFilter) {
    const minUnpairedLenPx = Math.max(24, minDim * 0.1);
    for (const item of items) {
      if (!item.rejectionReason && !pairedGap.has(item.idx) && item.lenPx < minUnpairedLenPx) {
        item.rejectionReason = "isolated_non_structural_stroke";
      }
    }
  }

  return items
    .filter((item) => !item.rejectionReason)
    .map((item) => {
      const isPaired = pairedGap.has(item.idx);
      const estThick = pairedGap.get(item.idx) ?? null;
      const confidence: WallCandidate["confidence"] =
        isPaired && item.inkSupport >= 0.72 ? "high" : isPaired || item.lenPx >= minDim * 0.16 ? "medium" : "low";
      return {
        id: `wall-cand-${item.idx}`,
        from: item.from,
        to: item.to,
        pxFrom: item.pxFrom,
        pxTo: item.pxTo,
        lengthPx: item.lenPx,
        angleRad: item.angleRad,
        inkSupport: Number(item.inkSupport.toFixed(3)),
        isPaired,
        estimatedThicknessPx: estThick !== null ? Number(estThick.toFixed(2)) : null,
        confidence,
        provenance: isPaired ? "verified" : "inferred",
        status: "retained",
      };
    });
}

function projectPointOnSegment(p: Pt, a: Pt, b: Pt): { t: number; q: Pt; dist: number } {
  const dx = b[0] - a[0]; const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  const q: Pt = [a[0] + dx * t, a[1] + dy * t];
  return { t, q, dist: Math.hypot(p[0] - q[0], p[1] - q[1]) };
}

function runAblatedStageB(retained: WallCandidate[], width: number, height: number, cfg: AblationConfig): WallGraphResult {
  const minDim = Math.min(width, height);
  const tolerancePx = Math.max(6, Math.min(28, Math.round(minDim * 0.022)));
  const mergePerpTol = Math.max(5, Math.min(20, Math.round(minDim * 0.018)));
  const cosCollinear = Math.cos((3.5 * Math.PI) / 180);
  const ordered = [...retained].sort((a, b) =>
    b.lengthPx - a.lengthPx || a.pxFrom[0] - b.pxFrom[0] || a.pxFrom[1] - b.pxFrom[1]);

  type ProtoWall = {
    id: string; ax: number; ay: number; bx: number; by: number; origA: Pt; origB: Pt;
    ux: number; uy: number; len: number; thicknessPx: number | null;
    confidence: WallCandidate["confidence"]; provenance: WallCandidate["provenance"]; mergedFromIds: string[];
  };
  const merged: ProtoWall[] = [];

  for (const cand of ordered) {
    const ux = (cand.pxTo[0] - cand.pxFrom[0]) / Math.max(1e-6, cand.lengthPx);
    const uy = (cand.pxTo[1] - cand.pxFrom[1]) / Math.max(1e-6, cand.lengthPx);
    let host: ProtoWall | undefined;
    let hostPerp = 0;

    if (cfg.mergeMode !== "none") {
      for (const existing of merged) {
        if (Math.abs(existing.ux * ux + existing.uy * uy) < cosCollinear) continue;
        const dx1 = cand.pxFrom[0] - existing.ax; const dy1 = cand.pxFrom[1] - existing.ay;
        const dx2 = cand.pxTo[0] - existing.ax; const dy2 = cand.pxTo[1] - existing.ay;
        const p1 = -existing.uy * dx1 + existing.ux * dy1;
        const p2 = -existing.uy * dx2 + existing.ux * dy2;
        const avgPerp = (p1 + p2) / 2;
        if (Math.abs(avgPerp) > mergePerpTol) continue;

        const t1 = existing.ux * dx1 + existing.uy * dy1;
        const t2 = existing.ux * dx2 + existing.uy * dy2;
        const lo = Math.min(t1, t2); const hi = Math.max(t1, t2);

        if (cfg.mergeMode === "double_line_only") {
          const ov = Math.min(existing.len, hi) - Math.max(0, lo);
          if (Math.abs(avgPerp) > 2 && ov >= Math.min(existing.len, cand.lengthPx) * 0.25) {
            host = existing; hostPerp = avgPerp; break;
          }
        } else if (cfg.mergeMode === "collinear_only") {
          if (Math.abs(avgPerp) <= 2 && hi >= -tolerancePx && lo <= existing.len + tolerancePx) {
            host = existing; hostPerp = avgPerp; break;
          }
        } else {
          if (hi >= -tolerancePx && lo <= existing.len + tolerancePx) {
            host = existing; hostPerp = avgPerp; break;
          }
        }
      }
    }

    if (host) {
      host.mergedFromIds.push(cand.id);
      const dx1 = cand.pxFrom[0] - host.ax; const dy1 = cand.pxFrom[1] - host.ay;
      const dx2 = cand.pxTo[0] - host.ax; const dy2 = cand.pxTo[1] - host.ay;
      const t1 = host.ux * dx1 + host.uy * dy1; const t2 = host.ux * dx2 + host.uy * dy2;
      const newMin = Math.min(0, t1, t2); const newMax = Math.max(host.len, t1, t2);
      const shift = Math.abs(hostPerp) > 2 ? hostPerp / 2 : 0;
      const baseAx = host.ax + (-host.uy) * shift;
      const baseAy = host.ay + host.ux * shift;
      host.ax = baseAx + host.ux * newMin; host.ay = baseAy + host.uy * newMin;
      host.bx = baseAx + host.ux * newMax; host.by = baseAy + host.uy * newMax;
      host.len = Math.hypot(host.bx - host.ax, host.by - host.ay);
      if (cand.estimatedThicknessPx !== null) {
        host.thicknessPx = host.thicknessPx !== null ? (host.thicknessPx + cand.estimatedThicknessPx) / 2 : cand.estimatedThicknessPx;
      } else if (Math.abs(hostPerp) >= 2.5) {
        host.thicknessPx = Number(Math.abs(hostPerp).toFixed(2));
      }
      if (cand.confidence === "high") host.confidence = "high";
      if (cand.provenance === "verified") host.provenance = "verified";
    } else {
      merged.push({
        id: `wall-edge-${merged.length + 1}`,
        ax: cand.pxFrom[0], ay: cand.pxFrom[1], bx: cand.pxTo[0], by: cand.pxTo[1],
        origA: cand.from, origB: cand.to, ux, uy, len: cand.lengthPx,
        thicknessPx: cand.estimatedThicknessPx, confidence: cand.confidence, provenance: cand.provenance,
        mergedFromIds: [cand.id],
      });
    }
  }

  const snapAdjustments: SnapAdjustment[] = [];
  const rejectedAmbiguous: AmbiguousJunctionRejection[] = [];
  const clusterNodes: { point: Pt; sum: Pt; count: number; refs: { wallIdx: number; end: "a" | "b" }[] }[] = [];

  if (cfg.useCornerSnap) {
    for (let wi = 0; wi < merged.length; wi++) {
      for (const end of ["a", "b"] as const) {
        const pt: Pt = end === "a" ? [merged[wi].ax, merged[wi].ay] : [merged[wi].bx, merged[wi].by];
        const matches = clusterNodes
          .map((node, ni) => ({ ni, d: Math.hypot(node.point[0] - pt[0], node.point[1] - pt[1]) }))
          .filter((m) => m.d <= tolerancePx)
          .sort((x, y) => x.d - y.d);
        if (matches.length > 1 && Math.abs(matches[1].d - matches[0].d) < tolerancePx * 0.35) {
          rejectedAmbiguous.push({ wallId: merged[wi].id, end, atPx: pt, candidateCount: matches.length, reason: "ambiguous corner" });
          continue;
        }
        if (matches.length >= 1) {
          const target = clusterNodes[matches[0].ni];
          target.sum = [target.sum[0] + pt[0], target.sum[1] + pt[1]];
          target.count++;
          target.point = [target.sum[0] / target.count, target.sum[1] / target.count];
          target.refs.push({ wallIdx: wi, end });
        } else {
          clusterNodes.push({ point: [...pt], sum: [...pt], count: 1, refs: [{ wallIdx: wi, end }] });
        }
      }
    }
    for (const node of clusterNodes) {
      if (node.count < 2) continue;
      for (const ref of node.refs) {
        const w = merged[ref.wallIdx];
        const orig: Pt = ref.end === "a" ? [w.ax, w.ay] : [w.bx, w.by];
        const dist = Math.hypot(node.point[0] - orig[0], node.point[1] - orig[1]);
        if (dist > 0.5) {
          snapAdjustments.push({ wallId: w.id, end: ref.end, fromPx: orig, toPx: [node.point[0], node.point[1]], distancePx: Number(dist.toFixed(2)), reason: "corner_merge" });
        }
        if (ref.end === "a") { w.ax = node.point[0]; w.ay = node.point[1]; } else { w.bx = node.point[0]; w.by = node.point[1]; }
      }
    }
  }

  if (cfg.useTSnap) {
    for (let wi = 0; wi < merged.length; wi++) {
      const w = merged[wi];
      for (const end of ["a", "b"] as const) {
        const pt: Pt = end === "a" ? [w.ax, w.ay] : [w.bx, w.by];
        const degree = cfg.useCornerSnap
          ? (clusterNodes.find((n) => n.refs.some((r) => r.wallIdx === wi && r.end === end))?.count ?? 1)
          : 1;
        if (degree >= 2) continue;
        const tHits: { targetIdx: number; q: Pt; dist: number }[] = [];
        for (let ti = 0; ti < merged.length; ti++) {
          if (ti === wi) continue;
          const target = merged[ti];
          const proj = projectPointOnSegment(pt, [target.ax, target.ay], [target.bx, target.by]);
          if (proj.t > 0.04 && proj.t < 0.96 && proj.dist > 0.5 && proj.dist <= tolerancePx) {
            tHits.push({ targetIdx: ti, q: proj.q, dist: proj.dist });
          }
        }
        tHits.sort((x, y) => x.dist - y.dist);
        if (tHits.length > 1 && Math.abs(tHits[1].dist - tHits[0].dist) < tolerancePx * 0.35) {
          rejectedAmbiguous.push({ wallId: w.id, end, atPx: pt, candidateCount: tHits.length, reason: "ambiguous T-junction" });
          continue;
        }
        if (tHits.length >= 1) {
          const best = tHits[0];
          snapAdjustments.push({ wallId: w.id, end, fromPx: pt, toPx: best.q, distancePx: Number(best.dist.toFixed(2)), reason: "t_junction_snap" });
          if (end === "a") { w.ax = best.q[0]; w.ay = best.q[1]; } else { w.bx = best.q[0]; w.by = best.q[1]; }
        }
      }
    }
  }

  const finalWalls: SnappedWallEdge[] = [];
  for (const w of merged) {
    if (Math.hypot(w.bx - w.ax, w.by - w.ay) < 4) continue;
    finalWalls.push({
      id: w.id, originalFrom: w.origA, originalTo: w.origB,
      from: [w.ax / (width - 1), w.ay / (height - 1)], to: [w.bx / (width - 1), w.by / (height - 1)],
      pxFrom: [Number(w.ax.toFixed(2)), Number(w.ay.toFixed(2))], pxTo: [Number(w.bx.toFixed(2)), Number(w.by.toFixed(2))],
      thicknessPx: w.thicknessPx, confidence: w.confidence, provenance: w.provenance, mergedFromIds: w.mergedFromIds,
    });
  }

  const junctions: WallJunction[] = [];
  if (cfg.buildJunctions) {
    const jNodes: { pt: Pt; wallIds: Set<string>; tInteriorCount: number }[] = [];
    const addNode = (pt: Pt, wallId: string) => {
      const hit = jNodes.find((n) => Math.hypot(n.pt[0] - pt[0], n.pt[1] - pt[1]) <= 2.5);
      if (hit) hit.wallIds.add(wallId);
      else jNodes.push({ pt: [pt[0], pt[1]], wallIds: new Set([wallId]), tInteriorCount: 0 });
    };
    for (const w of finalWalls) { addNode(w.pxFrom, w.id); addNode(w.pxTo, w.id); }
    for (const node of jNodes) {
      for (const w of finalWalls) {
        if (node.wallIds.has(w.id)) continue;
        const proj = projectPointOnSegment(node.pt, w.pxFrom, w.pxTo);
        if (proj.t > 0.04 && proj.t < 0.96 && proj.dist <= 3.0) {
          node.wallIds.add(w.id); node.tInteriorCount++;
        }
      }
    }
    for (let idx = 0; idx < jNodes.length; idx++) {
      const n = jNodes[idx];
      const deg = n.wallIds.size + n.tInteriorCount;
      const kind: JunctionKind = n.wallIds.size === 1 ? "endpoint" : deg >= 4 ? "cross" : n.tInteriorCount > 0 ? "T" : "L";
      junctions.push({
        id: `junction-${idx + 1}`,
        point: [Number((n.pt[0] / (width - 1)).toFixed(4)), Number((n.pt[1] / (height - 1)).toFixed(4))],
        pxPoint: [Number(n.pt[0].toFixed(2)), Number(n.pt[1].toFixed(2))],
        kind,
        wallIds: [...n.wallIds].sort(),
      });
    }
  }

  return { walls: finalWalls, junctions, snapAdjustments, rejectedAmbiguous, tolerancePx };
}

// --- Geometry matching & scoring helpers ---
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
      if (Math.abs(d1.t - d2.t) > 0.05 && (!best || dm.dist < best.midDispPx)) {
        best = { wall: rw, midDispPx: dm.dist };
      }
    }
  }
  return best;
}

function evaluateOutputs(
  segs: { id: string; a: Pt; b: Pt; thicknessPx: number | null }[],
  junctions: WallJunction[] | null,
  snaps: SnapAdjustment[],
  rejectedAmbiguousCount: number,
  ref: RefFixture,
) {
  const tp: { id: string; a: Pt; b: Pt; refId: string; dispPx: number; thicknessPx: number | null }[] = [];
  const fp: { id: string; a: Pt; b: Pt; bucket: FpBucket }[] = [];
  const uncertain: { id: string; a: Pt; b: Pt }[] = [];
  const covered = new Map<string, [number, number][]>();

  for (const s of segs) {
    const m = matchSegmentToRefs(s.a, s.b, ref.refWalls, ref.tolPx);
    if (m) {
      tp.push({ id: s.id, a: s.a, b: s.b, refId: m.wall.id, dispPx: m.midDispPx, thicknessPx: s.thicknessPx });
      const t1 = pointToSegDist(s.a, m.wall.a, m.wall.b).t;
      const t2 = pointToSegDist(s.b, m.wall.a, m.wall.b).t;
      const arr = covered.get(m.wall.id) ?? [];
      arr.push([Math.min(t1, t2), Math.max(t1, t2)]);
      covered.set(m.wall.id, arr);
    } else if (ref.uncertainBoxes.some((bx) => segInBox(s.a, s.b, bx))) {
      uncertain.push({ id: s.id, a: s.a, b: s.b });
    } else {
      const zone = ref.fpZones.find((z) => segInBox(s.a, s.b, z.box));
      fp.push({ id: s.id, a: s.a, b: s.b, bucket: zone ? zone.label : "other" });
    }
  }

  const missedRefWallIds: string[] = [];
  let totalRefLen = 0;
  let coveredLen = 0;
  for (const rw of ref.refWalls) {
    const len = Math.hypot(rw.b[0] - rw.a[0], rw.b[1] - rw.a[1]);
    totalRefLen += len;
    const intervals = (covered.get(rw.id) ?? []).sort((x, y) => x[0] - y[0]);
    let mergedFrac = 0; let curLo = -1; let curHi = -1;
    for (const [lo, hi] of intervals) {
      if (lo > curHi) { if (curHi > curLo) mergedFrac += curHi - curLo; curLo = lo; curHi = hi; }
      else curHi = Math.max(curHi, hi);
    }
    if (curHi > curLo) mergedFrac += curHi - curLo;
    coveredLen += mergedFrac * len;
    if (mergedFrac < 0.45) missedRefWallIds.push(rw.id);
  }

  const scored = tp.length + fp.length;
  const precision = scored > 0 ? tp.length / scored : 0;
  const recall = ref.refWalls.length > 0 ? (ref.refWalls.length - missedRefWallIds.length) / ref.refWalls.length : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  const fpByCategory: Record<FpBucket, number> = {
    furniture_and_cabinetry: 0, kitchen_counters: 0, ceiling_coffer_beams: 0, stair_treads_and_radial: 0,
    sheet_borders_and_inset: 0, dimensions_and_annotations: 0, dual_plan_dividers: 0, other: 0,
  };
  for (const item of fp) fpByCategory[item.bucket]++;

  const tpThicknesses = tp.map((t) => t.thicknessPx).filter((v): v is number => v !== null);
  const nullThicknessTp = tp.filter((t) => t.thicknessPx === null).length;
  const meanDispPx = tp.length > 0 ? Number((tp.reduce((acc, t) => acc + t.dispPx, 0) / tp.length).toFixed(2)) : 0;
  const maxDispPx = tp.length > 0 ? Number(Math.max(...tp.map((t) => t.dispPx)).toFixed(2)) : 0;

  let junctionPrecision: number | null = null;
  let junctionRecall: number | null = null;
  let danglingCount = 0;
  if (junctions) {
    const tpIds = new Set(tp.map((t) => t.id));
    let genuineJ = 0; let falseJ = 0;
    const matchedRefJ = new Set<number>();
    for (const j of junctions) {
      if (j.kind === "endpoint") { danglingCount++; continue; }
      if (ref.uncertainBoxes.some((bx) => inBox(j.pxPoint, bx))) continue;
      const allTp = j.wallIds.every((id) => tpIds.has(id));
      const refIdx = ref.refJunctions.findIndex((rj) => Math.hypot(j.pxPoint[0] - rj[0], j.pxPoint[1] - rj[1]) <= ref.tolPx * 1.8);
      if (allTp) { genuineJ++; if (refIdx >= 0) matchedRefJ.add(refIdx); }
      else falseJ++;
    }
    junctionPrecision = genuineJ + falseJ > 0 ? Number((genuineJ / (genuineJ + falseJ)).toFixed(3)) : 0;
    junctionRecall = ref.refJunctions.length > 0 ? Number((matchedRefJ.size / ref.refJunctions.length).toFixed(3)) : 0;
  }

  return {
    outputCount: segs.length,
    tpCount: tp.length,
    fpCount: fp.length,
    uncertainExcludedCount: uncertain.length,
    fnCount: missedRefWallIds.length,
    missedRefWallIds,
    precision: Number(precision.toFixed(3)),
    recall: Number(recall.toFixed(3)),
    f1: Number(f1.toFixed(3)),
    lengthRecall: Number((totalRefLen > 0 ? coveredLen / totalRefLen : 0).toFixed(3)),
    junctionPrecision,
    junctionRecall,
    danglingEndpoints: danglingCount,
    snapCount: snaps.length,
    ambiguousSnapCount: rejectedAmbiguousCount,
    thicknessErrors: {
      nullThicknessTpCount: nullThicknessTp,
      minTpThicknessPx: tpThicknesses.length ? Number(Math.min(...tpThicknesses).toFixed(2)) : null,
      maxTpThicknessPx: tpThicknesses.length ? Number(Math.max(...tpThicknesses).toFixed(2)) : null,
    },
    wallDisplacementPx: { mean: meanDispPx, max: maxDispPx },
    fpByCategory,
    _vis: { tp, fp, fnRefs: ref.refWalls.filter((rw) => missedRefWallIds.includes(rw.id)), junctions: junctions ?? [], snaps },
  };
}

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

describe("Controlled Stage A/B Ablation Audit", () => {
  it("runs all 15 controlled ablation experiments, verifies EXP-12 parity, traces FNs, and writes overlays", async () => {
    mkdirSync(EXP_DIR, { recursive: true });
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

    const allResults: Record<string, unknown>[] = [];
    const fnTraces: Record<string, unknown>[] = [];
    const overlayHashes: Record<string, string> = {};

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
      for (let i = 0; i + 3 < coords.length; i += 4) {
        const [x1, y1, x2, y2] = coords.subarray(i, i + 4);
        rawLines.push({ from: [x1 / (width - 1), y1 / (height - 1)], to: [x2 / (width - 1), y2 / (height - 1)] });
      }
      src.delete(); gray.delete(); blurred.delete(); edges.delete(); detected.delete();

      // Exact production Stage A + B for parity check against EXP-12
      const prodStageA = filterWallCandidatesStageA(rawLines, lineArt);
      const prodStageB = buildWallJunctionGraphStageB(prodStageA.retainedWalls, width, height);

      for (const cfg of EXPERIMENTS) {
        const retained = runAblatedStageA(rawLines, lineArt, cfg);
        let segs: { id: string; a: Pt; b: Pt; thicknessPx: number | null }[];
        let junctions: WallJunction[] | null = null;
        let snaps: SnapAdjustment[] = [];
        let ambCount = 0;

        if (cfg.runStageB) {
          const b = runAblatedStageB(retained, width, height, cfg);
          segs = b.walls.map((w) => ({ id: w.id, a: w.pxFrom, b: w.pxTo, thicknessPx: w.thicknessPx }));
          junctions = b.junctions;
          snaps = b.snapAdjustments;
          ambCount = b.rejectedAmbiguous.length;
          if (cfg.id === "EXP-12") {
            expect(b.walls.length).toBe(prodStageB.walls.length);
            expect(b.junctions.length).toBe(prodStageB.junctions.length);
            expect(b.snapAdjustments.length).toBe(prodStageB.snapAdjustments.length);
          }
        } else {
          segs = retained.map((c) => ({ id: c.id, a: c.pxFrom, b: c.pxTo, thicknessPx: c.estimatedThicknessPx }));
        }

        const evalRes = evaluateOutputs(segs, junctions, snaps, ambCount, ref);
        const { _vis, ...metricsOnly } = evalRes;
        const record = { experimentId: cfg.id, label: cfg.label, stage: cfg.stage, fixtureId: ref.id, ...metricsOnly };
        allResults.push(record);

        // Save individual experiment JSON
        writeFileSync(path.join(EXP_DIR, `${cfg.id}-${ref.id}.json`), JSON.stringify(record, null, 2));

        // Render overlays for key differential experiments (Raw EXP-01, Stage A EXP-06, EXP-12 Full, EXP-14 Interaction)
        if (cfg.id === "EXP-01" || cfg.id === "EXP-06" || cfg.id === "EXP-12" || cfg.id === "EXP-14") {
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
            <rect width="100%" height="100%" fill="rgba(255,255,255,0.45)"/>
            ${ref.refWalls.map((rw) => `<line x1="${rw.a[0]}" y1="${rw.a[1]}" x2="${rw.b[0]}" y2="${rw.b[1]}" stroke="#2e7d32" stroke-width="4.5" stroke-opacity="0.3"/>`).join("")}
            ${_vis.fnRefs.map((rw) => `<line x1="${rw.a[0]}" y1="${rw.a[1]}" x2="${rw.b[0]}" y2="${rw.b[1]}" stroke="#8e24aa" stroke-width="3" stroke-dasharray="7 4"/>`).join("")}
            ${_vis.tp.map((s) => `<line x1="${s.a[0]}" y1="${s.a[1]}" x2="${s.b[0]}" y2="${s.b[1]}" stroke="#0d47a1" stroke-width="2.4"/>`).join("")}
            ${_vis.fp.map((s) => `<line x1="${s.a[0]}" y1="${s.a[1]}" x2="${s.b[0]}" y2="${s.b[1]}" stroke="#d32f2f" stroke-width="2"/>`).join("")}
            ${_vis.junctions.filter((j) => j.kind !== "endpoint").map((j) => `<circle cx="${j.pxPoint[0]}" cy="${j.pxPoint[1]}" r="3.5" fill="#1b5e20" stroke="#fff" stroke-width="0.8"/>`).join("")}
            ${_vis.snaps.map((sn) => `<line x1="${sn.fromPx[0]}" y1="${sn.fromPx[1]}" x2="${sn.toPx[0]}" y2="${sn.toPx[1]}" stroke="#00bcd4" stroke-width="1.6"/>`).join("")}
          </svg>`;
          const ovPath = path.join(OVERLAY_DIR, `${cfg.id}-${ref.id}.png`);
          await sharp(ref.file).resize(width, height).composite([{ input: Buffer.from(svg) }]).png().toFile(ovPath);
          overlayHashes[ovPath] = createHash("sha256").update(readFileSync(ovPath)).digest("hex").toUpperCase();
        }

        // Trace every missed reference wall in EXP-12 back through raw Hough -> Stage A -> Stage B
        if (cfg.id === "EXP-12") {
          for (const rwId of evalRes.missedRefWallIds) {
            const rw = ref.refWalls.find((r) => r.id === rwId)!;
            const rawMatches = prodStageA.allCandidates.filter((c) => matchSegmentToRefs(c.pxFrom, c.pxTo, [rw], ref.tolPx) !== null);
            const rejectedByReason: Record<string, number> = {};
            for (const c of rawMatches.filter((m) => m.status === "rejected")) {
              const r = c.rejectionReason ?? "unknown";
              rejectedByReason[r] = (rejectedByReason[r] ?? 0) + 1;
            }
            const retainedMatches = rawMatches.filter((m) => m.status === "retained");
            const stageBMatches = prodStageB.walls.filter((w) => matchSegmentToRefs(w.pxFrom, w.pxTo, [rw], ref.tolPx) !== null);
            fnTraces.push({
              fixtureId: ref.id,
              refWallId: rw.id,
              kind: rw.kind,
              rawHoughMatchCount: rawMatches.length,
              rejectedByStageA: rejectedByReason,
              retainedAfterStageA: retainedMatches.length,
              stageBMatchCount: stageBMatches.length,
              cause:
                rawMatches.length === 0 ? "absent_in_raw_hough" :
                retainedMatches.length === 0 ? "rejected_by_stage_a" :
                stageBMatches.length === 0 ? "lost_or_shifted_in_stage_b_merge_snap" :
                "partial_coverage_below_45pct",
            });
          }
        }
      }
    }

    writeFileSync(path.join(ABLATION_DIR, "ablation-results.json"), JSON.stringify(allResults, null, 2));
    writeFileSync(path.join(ABLATION_DIR, "fn-root-cause-traces.json"), JSON.stringify(fnTraces, null, 2));
    writeFileSync(path.join(ABLATION_DIR, "overlay-hashes.json"), JSON.stringify(overlayHashes, null, 2));
    expect(allResults).toHaveLength(FIXTURE_REFS.length * EXPERIMENTS.length);
  }, 30_000);
});
