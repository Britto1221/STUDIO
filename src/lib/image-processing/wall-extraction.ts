import type { StructuralLine } from "./structural-plan";
import type { Img } from "./ops";

export type Pt = [number, number];

export type RejectionReason =
  | "too_short"
  | "isolated_glyph_or_furniture"
  | "sheet_border"
  | "stair_tread_cluster"
  | "low_wall_ink_support"
  | "isolated_non_structural_stroke";

export type WallCandidate = {
  id: string;
  /** Normalised [0..1] coordinates from source image. */
  from: Pt;
  to: Pt;
  /** Pixel coordinates in source image. */
  pxFrom: Pt;
  pxTo: Pt;
  lengthPx: number;
  angleRad: number;
  inkSupport: number;
  isPaired: boolean;
  estimatedThicknessPx: number | null;
  confidence: "high" | "medium" | "low";
  provenance: "verified" | "inferred";
  status: "retained" | "rejected";
  rejectionReason?: RejectionReason;
};

export type JunctionKind = "L" | "T" | "cross" | "endpoint";

export type WallJunction = {
  id: string;
  point: Pt;
  pxPoint: Pt;
  kind: JunctionKind;
  wallIds: string[];
};

export type SnapAdjustment = {
  wallId: string;
  end: "a" | "b";
  fromPx: Pt;
  toPx: Pt;
  distancePx: number;
  reason: "corner_merge" | "t_junction_snap" | "collinear_merge";
};

export type AmbiguousJunctionRejection = {
  wallId: string;
  end: "a" | "b";
  atPx: Pt;
  candidateCount: number;
  reason: string;
};

export type SnappedWallEdge = {
  id: string;
  originalFrom: Pt;
  originalTo: Pt;
  from: Pt;
  to: Pt;
  pxFrom: Pt;
  pxTo: Pt;
  thicknessPx: number | null;
  confidence: "high" | "medium" | "low";
  provenance: "verified" | "inferred";
  mergedFromIds: string[];
};

export type WallGraphResult = {
  walls: SnappedWallEdge[];
  junctions: WallJunction[];
  snapAdjustments: SnapAdjustment[];
  rejectedAmbiguous: AmbiguousJunctionRejection[];
  tolerancePx: number;
};

export type StageAResult = {
  allCandidates: WallCandidate[];
  retainedWalls: WallCandidate[];
  rejectedCandidates: WallCandidate[];
  removedSmallComponents: number;
  metrics: {
    rawCount: number;
    retainedCount: number;
    rejectedCount: number;
    rejectionBreakdown: Record<RejectionReason, number>;
  };
};

/**
 * Suppresses isolated small ink components (text letters, dimension digits, free-standing furniture
 * symbols, scale-bar ticks) from a dark-on-light binary line-art mask without removing continuous wall networks.
 */
export function filterWallConnectedComponents(
  lineArt: Img,
): { cleanMask: Uint8Array; removedCount: number; totalComponents: number } {
  const { width, height, data } = lineArt;
  const total = width * height;
  const mask = new Uint8Array(total);
  for (let p = 0; p < total; p++) {
    mask[p] = data[p * 4] < 128 ? 1 : 0;
  }

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const cleanMask = new Uint8Array(total);
  const minDim = Math.min(width, height);
  const minStructuralSpanPx = Math.max(10, minDim * 0.055);
  const minIsolatedPixels = Math.max(24, Math.round(total * 0.00045));

  let removedCount = 0;
  let totalComponents = 0;

  for (let start = 0; start < total; start++) {
    if (mask[start] !== 1 || visited[start]) continue;
    totalComponents++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;

    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;

    while (head < tail) {
      const p = queue[head++];
      const x = p % width;
      const y = (p - x) / width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      // 8-connected neighborhood preserves diagonal wall junctions and angled bay corners.
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const np = ny * width + nx;
          if (mask[np] === 1 && !visited[np]) {
            visited[np] = 1;
            queue[tail++] = np;
          }
        }
      }
    }

    const spanX = maxX - minX + 1;
    const spanY = maxY - minY + 1;
    const maxSpan = Math.max(spanX, spanY);
    const keep = maxSpan >= minStructuralSpanPx || tail >= minIsolatedPixels;

    if (keep) {
      for (let i = 0; i < tail; i++) cleanMask[queue[i]] = 1;
    } else {
      removedCount++;
    }
  }

  return { cleanMask, removedCount, totalComponents };
}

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

/** Counts perpendicular white-space ink transitions to reject dashed/dotted furniture and hatching lines. */
function isSheetBorderSegment(x1: number, y1: number, x2: number, y2: number, width: number, height: number): boolean {
  const mx = (x1 + x2) / 2 / width;
  const my = (y1 + y2) / 2 / height;
  const dx = Math.abs(x2 - x1) / width;
  const dy = Math.abs(y2 - y1) / height;
  const nearHorizontalBorder = (my < 0.018 || my > 0.965) && dx > 0.35 && dy < 0.02;
  const nearVerticalBorder = (mx < 0.018 || mx > 0.982) && dy > 0.35 && dx < 0.02;
  return nearHorizontalBorder || nearVerticalBorder;
}

/**
 * Stage A: Deterministic filtering of raw Hough line segments using cleaned structural ink components,
 * sheet-border suppression, stair-tread repetition detection, parallel wall pairing, and ink continuity.
 */
export function filterWallCandidatesStageA(
  rawLines: StructuralLine[],
  lineArt: Img,
): StageAResult {
  const { width, height } = lineArt;
  const minDim = Math.min(width, height);
  const { cleanMask, removedCount } = filterWallConnectedComponents(lineArt);

  type RawItem = {
    idx: number;
    from: Pt;
    to: Pt;
    pxFrom: Pt;
    pxTo: Pt;
    lenPx: number;
    ux: number;
    uy: number;
    angleRad: number;
    inkSupport: number;
    rejectionReason?: RejectionReason;
  };

  const items: RawItem[] = rawLines.map((line, idx) => {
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

    if (lenPx < Math.max(18, minDim * 0.035)) {
      rejectionReason = "too_short";
    } else if (isSheetBorderSegment(x1, y1, x2, y2, width, height)) {
      rejectionReason = "sheet_border";
    } else if (inkSupport < 0.42) {
      // Text/furniture symbols stripped by connected-component filtering drop below 0.42 ink support.
      rejectionReason = inkSupport < 0.2 ? "isolated_glyph_or_furniture" : "low_wall_ink_support";
    }

    return {
      idx,
      from: line.from,
      to: line.to,
      pxFrom: [x1, y1],
      pxTo: [x2, y2],
      lenPx,
      ux,
      uy,
      angleRad,
      inkSupport,
      rejectionReason,
    };
  });

  // Detect parallel clusters (stair tread rungs & tight parallel hatching lines >= 4 rungs)
  const cosTol = Math.cos((3.5 * Math.PI) / 180);
  const treadMaxGap = minDim * 0.024;
  const clusterGroups: number[][] = [];
  const usedInCluster = new Set<number>();

  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (a.rejectionReason || usedInCluster.has(i)) continue;
    // Stair treads tend to be shorter interior spans; avoid suppressing full building walls.
    if (a.lenPx > minDim * 0.28) continue;

    const group = [i];
    const perps: number[] = [0];
    for (let j = 0; j < items.length; j++) {
      if (i === j || items[j].rejectionReason) continue;
      const b = items[j];
      if (Math.abs(a.lenPx - b.lenPx) > Math.max(14, a.lenPx * 0.3)) continue;
      const dot = Math.abs(a.ux * b.ux + a.uy * b.uy);
      if (dot < cosTol) continue;

      const dx1 = b.pxFrom[0] - a.pxFrom[0];
      const dy1 = b.pxFrom[1] - a.pxFrom[1];
      const dx2 = b.pxTo[0] - a.pxFrom[0];
      const dy2 = b.pxTo[1] - a.pxFrom[1];
      const perp = (-a.uy * dx1 + a.ux * dy1 + (-a.uy * dx2 + a.ux * dy2)) / 2;
      const t1 = a.ux * dx1 + a.uy * dy1;
      const t2 = a.ux * dx2 + a.uy * dy2;
      const ov = Math.min(a.lenPx, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2));
      if (ov < Math.min(a.lenPx, b.lenPx) * 0.65) continue;
      if (Math.abs(perp) <= treadMaxGap * 5) {
        group.push(j);
        perps.push(perp);
      }
    }

    if (group.length >= 4) {
      perps.sort((x, y) => x - y);
      const spacings = perps.slice(1).map((v, k) => v - perps[k]).filter((s) => s >= 2.5);
      if (spacings.length >= 3 && Math.max(...spacings) <= treadMaxGap) {
        clusterGroups.push(group);
        for (const id of group) usedInCluster.add(id);
      }
    }
  }
  for (const id of usedInCluster) {
    items[id].rejectionReason = "stair_tread_cluster";
  }

  // Pair remaining structural segments into double-line wall bands when parallel within wall-thickness bounds.
  const minWallGap = Math.max(2.5, minDim * 0.004);
  const maxWallGap = minDim * 0.036;
  const pairedGap = new Map<number, number>();
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (a.rejectionReason) continue;
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (b.rejectionReason) continue;
      const dot = Math.abs(a.ux * b.ux + a.uy * b.uy);
      if (dot < cosTol) continue;
      const dx1 = b.pxFrom[0] - a.pxFrom[0];
      const dy1 = b.pxFrom[1] - a.pxFrom[1];
      const dx2 = b.pxTo[0] - a.pxFrom[0];
      const dy2 = b.pxTo[1] - a.pxFrom[1];
      const perp1 = -a.uy * dx1 + a.ux * dy1;
      const perp2 = -a.uy * dx2 + a.ux * dy2;
      if (Math.sign(perp1) !== Math.sign(perp2) && Math.abs(perp1 - perp2) > 3) continue;
      const gap = (Math.abs(perp1) + Math.abs(perp2)) / 2;
      if (gap < minWallGap || gap > maxWallGap) continue;
      const t1 = a.ux * dx1 + a.uy * dy1;
      const t2 = a.ux * dx2 + a.uy * dy2;
      const ov = Math.min(a.lenPx, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2));
      if (ov < Math.min(a.lenPx, b.lenPx) * 0.45) continue;

      const prevA = pairedGap.get(i);
      if (prevA === undefined || gap < prevA) pairedGap.set(i, gap);
      const prevB = pairedGap.get(j);
      if (prevB === undefined || gap < prevB) pairedGap.set(j, gap);
    }
  }

  // Reject short unpaired strokes (< 10% minDim) that are typically furniture sides, door leaves, or annotation leaders.
  const minUnpairedLenPx = Math.max(24, minDim * 0.1);
  for (const item of items) {
    if (!item.rejectionReason && !pairedGap.has(item.idx) && item.lenPx < minUnpairedLenPx) {
      item.rejectionReason = "isolated_non_structural_stroke";
    }
  }

  const breakdown: Record<RejectionReason, number> = {
    too_short: 0,
    isolated_glyph_or_furniture: 0,
    sheet_border: 0,
    stair_tread_cluster: 0,
    low_wall_ink_support: 0,
    isolated_non_structural_stroke: 0,
  };

  const allCandidates: WallCandidate[] = items.map((item) => {
    const isPaired = pairedGap.has(item.idx);
    const estThick = pairedGap.get(item.idx) ?? null;
    if (item.rejectionReason) breakdown[item.rejectionReason]++;

    const confidence: WallCandidate["confidence"] = item.rejectionReason
      ? "low"
      : isPaired && item.inkSupport >= 0.72
        ? "high"
        : isPaired || item.lenPx >= minDim * 0.16
          ? "medium"
          : "low";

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
      provenance: isPaired && !item.rejectionReason ? "verified" : "inferred",
      status: item.rejectionReason ? "rejected" : "retained",
      ...(item.rejectionReason ? { rejectionReason: item.rejectionReason } : {}),
    };
  });

  const retainedWalls = allCandidates.filter((c) => c.status === "retained");
  const rejectedCandidates = allCandidates.filter((c) => c.status === "rejected");

  return {
    allCandidates,
    retainedWalls,
    rejectedCandidates,
    removedSmallComponents: removedCount,
    metrics: {
      rawCount: allCandidates.length,
      retainedCount: retainedWalls.length,
      rejectedCount: rejectedCandidates.length,
      rejectionBreakdown: breakdown,
    },
  };
}

function projectPointOnSegment(p: Pt, a: Pt, b: Pt): { t: number; q: Pt; dist: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 1e-9 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  const q: Pt = [a[0] + dx * t, a[1] + dy * t];
  return { t, q, dist: Math.hypot(p[0] - q[0], p[1] - q[1]) };
}

/**
 * Separates double-line wall-band pairing from junction-bounded collinear merging,
 * builds deterministic junction nodes, and snaps endpoints within grounded pixel tolerance
 * while rejecting ambiguous multi-target snaps.
 */
export function buildWallJunctionGraphStageB(
  retained: WallCandidate[],
  width: number,
  height: number,
): WallGraphResult {
  const minDim = Math.min(width, height);
  // Tolerance covers double-line wall half-thickness + small Hough gap without bridging room corridors.
  const tolerancePx = Math.max(6, Math.min(28, Math.round(minDim * 0.022)));
  const mergePerpTol = Math.max(5, Math.min(18, Math.round(minDim * 0.018)));
  const collinearPerpTol = Math.max(2.5, Math.min(4.5, minDim * 0.005));
  const divergenceTol = Math.max(3, minDim * 0.006);
  const junctionBlockTol = Math.max(5, Math.round(minDim * 0.015));
  const cosCollinear = Math.cos((3.5 * Math.PI) / 180);
  const cosJunctionCross = Math.cos((25 * Math.PI) / 180);

  // Deterministic sort by length descending, then coordinates.
  const ordered = [...retained].sort((a, b) =>
    b.lengthPx - a.lengthPx || a.pxFrom[0] - b.pxFrom[0] || a.pxFrom[1] - b.pxFrom[1]);

  type ProtoWall = {
    id: string;
    ax: number;
    ay: number;
    bx: number;
    by: number;
    origA: Pt;
    origB: Pt;
    ux: number;
    uy: number;
    len: number;
    thicknessPx: number | null;
    confidence: WallCandidate["confidence"];
    provenance: WallCandidate["provenance"];
    mergedFromIds: string[];
  };

  const makeProto = (cand: WallCandidate, id: string): ProtoWall => {
    const ux = (cand.pxTo[0] - cand.pxFrom[0]) / Math.max(1e-6, cand.lengthPx);
    const uy = (cand.pxTo[1] - cand.pxFrom[1]) / Math.max(1e-6, cand.lengthPx);
    return {
      id,
      ax: cand.pxFrom[0],
      ay: cand.pxFrom[1],
      bx: cand.pxTo[0],
      by: cand.pxTo[1],
      origA: cand.from,
      origB: cand.to,
      ux,
      uy,
      len: cand.lengthPx,
      thicknessPx: cand.estimatedThicknessPx,
      confidence: cand.confidence,
      provenance: cand.provenance,
      mergedFromIds: [cand.id],
    };
  };

  // B1a. Double-line wall-band pairing ONLY (requires substantial overlap, consistent separation,
  // and rejects wider cabinetry/furniture pairs when a tighter wall thickness is already established).
  const pairedWalls: ProtoWall[] = [];
  for (const cand of ordered) {
    const ux = (cand.pxTo[0] - cand.pxFrom[0]) / Math.max(1e-6, cand.lengthPx);
    const uy = (cand.pxTo[1] - cand.pxFrom[1]) / Math.max(1e-6, cand.lengthPx);

    let host: ProtoWall | undefined;
    let hostPerp = 0;
    let bestScore = Infinity;

    for (const existing of pairedWalls) {
      const dot = Math.abs(existing.ux * ux + existing.uy * uy);
      if (dot < cosCollinear) continue;
      const dx1 = cand.pxFrom[0] - existing.ax;
      const dy1 = cand.pxFrom[1] - existing.ay;
      const dx2 = cand.pxTo[0] - existing.ax;
      const dy2 = cand.pxTo[1] - existing.ay;
      const p1 = -existing.uy * dx1 + existing.ux * dy1;
      const p2 = -existing.uy * dx2 + existing.ux * dy2;
      // Reject crossing or diverging pairs along the span.
      if (Math.abs(p1 - p2) > divergenceTol) continue;
      if (Math.sign(p1) !== Math.sign(p2) && Math.abs(p1) > 2 && Math.abs(p2) > 2) continue;

      const avgPerp = (p1 + p2) / 2;
      const absPerp = Math.abs(avgPerp);
      if (absPerp > mergePerpTol) continue;

      // Prevent pulling an already-paired wall face onto wider adjacent cabinetry/furniture.
      if (existing.thicknessPx !== null && absPerp > 6 && absPerp > existing.thicknessPx * 1.45 + 2.5) {
        continue;
      }

      const t1 = existing.ux * dx1 + existing.uy * dy1;
      const t2 = existing.ux * dx2 + existing.uy * dy2;
      const lo = Math.min(t1, t2);
      const hi = Math.max(t1, t2);
      const overlap = Math.min(existing.len, hi) - Math.max(0, lo);
      if (overlap < Math.min(existing.len, cand.lengthPx) * 0.45) continue;

      if (absPerp < bestScore) {
        bestScore = absPerp;
        host = existing;
        hostPerp = avgPerp;
      }
    }

    if (host) {
      host.mergedFromIds.push(cand.id);
      const dx1 = cand.pxFrom[0] - host.ax;
      const dy1 = cand.pxFrom[1] - host.ay;
      const dx2 = cand.pxTo[0] - host.ax;
      const dy2 = cand.pxTo[1] - host.ay;
      const t1 = host.ux * dx1 + host.uy * dy1;
      const t2 = host.ux * dx2 + host.uy * dy2;
      const absPerp = Math.abs(hostPerp);

      // Only shift centerline when both segments are comparable in length or tightly co-facial,
      // preventing short adjacent fragments from pulling a long exterior wall off-axis.
      const allowCenterShift = absPerp > 2 && cand.lengthPx >= host.len * 0.35;
      const shift = allowCenterShift ? hostPerp / 2 : 0;
      const nx = -host.uy;
      const ny = host.ux;
      const baseAx = host.ax + nx * shift;
      const baseAy = host.ay + ny * shift;

      // Keep double-line spans bounded to overlapping/tightly adjacent extent (avoid cross-junction extension).
      const newMin = absPerp <= 2.5 ? Math.min(0, t1, t2) : 0;
      const newMax = absPerp <= 2.5 ? Math.max(host.len, t1, t2) : host.len;
      host.ax = baseAx + host.ux * newMin;
      host.ay = baseAy + host.uy * newMin;
      host.bx = baseAx + host.ux * newMax;
      host.by = baseAy + host.uy * newMax;
      host.len = Math.hypot(host.bx - host.ax, host.by - host.ay);

      if (cand.estimatedThicknessPx !== null) {
        host.thicknessPx = host.thicknessPx !== null
          ? Number(((host.thicknessPx + cand.estimatedThicknessPx) / 2).toFixed(2))
          : cand.estimatedThicknessPx;
      } else if (absPerp >= 2.5) {
        host.thicknessPx = Number(absPerp.toFixed(2));
      }
      if (cand.confidence === "high") host.confidence = "high";
      if (cand.provenance === "verified") host.provenance = "verified";
    } else {
      pairedWalls.push(makeProto(cand, `wall-edge-${pairedWalls.length + 1}`));
    }
  }

  // B1b. Junction-bounded collinear merging: only merge collinear same-axis segments
  // when no independently supported perpendicular wall crosses or terminates at the boundary.
  const hasPerpendicularJunctionBetween = (host: ProtoWall, gapStart: number, gapEnd: number): boolean => {
    const lo = Math.min(gapStart, gapEnd) - junctionBlockTol;
    const hi = Math.max(gapStart, gapEnd) + junctionBlockTol;
    for (const other of pairedWalls) {
      if (other.id === host.id) continue;
      if (Math.abs(host.ux * other.ux + host.uy * other.uy) > cosJunctionCross) continue;
      if (other.len < Math.max(18, minDim * 0.035)) continue;

      for (const ep of [[other.ax, other.ay] as Pt, [other.bx, other.by] as Pt]) {
        const dx = ep[0] - host.ax;
        const dy = ep[1] - host.ay;
        const t = host.ux * dx + host.uy * dy;
        const perp = Math.abs(-host.uy * dx + host.ux * dy);
        if (perp <= junctionBlockTol && t >= lo && t <= hi) return true;
      }

      // Check segment-line intersection along host axis within [lo, hi].
      const dx1 = other.ax - host.ax;
      const dy1 = other.ay - host.ay;
      const dx2 = other.bx - host.ax;
      const dy2 = other.by - host.ay;
      const p1 = -host.uy * dx1 + host.ux * dy1;
      const p2 = -host.uy * dx2 + host.ux * dy2;
      if ((p1 <= junctionBlockTol && p2 >= -junctionBlockTol) || (p2 <= junctionBlockTol && p1 >= -junctionBlockTol)) {
        const denom = Math.abs(p1 - p2);
        const frac = denom > 1e-6 ? Math.abs(p1) / denom : 0.5;
        const t1 = host.ux * dx1 + host.uy * dy1;
        const t2 = host.ux * dx2 + host.uy * dy2;
        const tCross = t1 + (t2 - t1) * Math.max(0, Math.min(1, frac));
        if (tCross >= lo && tCross <= hi) return true;
      }
    }
    return false;
  };

  const merged: ProtoWall[] = [];
  for (const wall of pairedWalls) {
    let host: ProtoWall | undefined;
    for (const existing of merged) {
      const dot = Math.abs(existing.ux * wall.ux + existing.uy * wall.uy);
      if (dot < cosCollinear) continue;
      const dx1 = wall.ax - existing.ax;
      const dy1 = wall.ay - existing.ay;
      const dx2 = wall.bx - existing.ax;
      const dy2 = wall.by - existing.ay;
      const p1 = -existing.uy * dx1 + existing.ux * dy1;
      const p2 = -existing.uy * dx2 + existing.ux * dy2;
      if (Math.abs(p1 - p2) > divergenceTol) continue;
      if (Math.abs((p1 + p2) / 2) > collinearPerpTol) continue;

      const t1 = existing.ux * dx1 + existing.uy * dy1;
      const t2 = existing.ux * dx2 + existing.uy * dy2;
      const lo = Math.min(t1, t2);
      const hi = Math.max(t1, t2);
      if (hi < -tolerancePx || lo > existing.len + tolerancePx) continue;

      // Never bridge across an intersecting perpendicular wall/corner junction.
      const gapLo = hi < 0 ? hi : lo > existing.len ? existing.len : Math.max(0, lo);
      const gapHi = hi < 0 ? 0 : lo > existing.len ? lo : Math.min(existing.len, hi);
      if (hasPerpendicularJunctionBetween(existing, gapLo, gapHi)) continue;

      host = existing;
      break;
    }

    if (host) {
      host.mergedFromIds.push(...wall.mergedFromIds);
      const dx1 = wall.ax - host.ax;
      const dy1 = wall.ay - host.ay;
      const dx2 = wall.bx - host.ax;
      const dy2 = wall.by - host.ay;
      const t1 = host.ux * dx1 + host.uy * dy1;
      const t2 = host.ux * dx2 + host.uy * dy2;
      const newMin = Math.min(0, t1, t2);
      const newMax = Math.max(host.len, t1, t2);
      const baseAx = host.ax;
      const baseAy = host.ay;
      host.ax = baseAx + host.ux * newMin;
      host.ay = baseAy + host.uy * newMin;
      host.bx = baseAx + host.ux * newMax;
      host.by = baseAy + host.uy * newMax;
      host.len = Math.hypot(host.bx - host.ax, host.by - host.ay);
      if (wall.thicknessPx !== null) {
        host.thicknessPx = host.thicknessPx !== null
          ? Number(((host.thicknessPx + wall.thicknessPx) / 2).toFixed(2))
          : wall.thicknessPx;
      }
      if (wall.confidence === "high") host.confidence = "high";
      if (wall.provenance === "verified") host.provenance = "verified";
    } else {
      merged.push({ ...wall, id: `wall-edge-${merged.length + 1}` });
    }
  }

  // 2. Snap endpoints cleanly to nearby corners/T-junctions while rejecting ambiguous multi-target snaps.
  const snapAdjustments: SnapAdjustment[] = [];
  const rejectedAmbiguous: AmbiguousJunctionRejection[] = [];
  const clusterNodes: { point: Pt; sum: Pt; count: number; refs: { wallIdx: number; end: "a" | "b" }[] }[] = [];

  for (let wi = 0; wi < merged.length; wi++) {
    for (const end of ["a", "b"] as const) {
      const pt: Pt = end === "a" ? [merged[wi].ax, merged[wi].ay] : [merged[wi].bx, merged[wi].by];
      const matches = clusterNodes
        .map((node, ni) => ({ ni, d: Math.hypot(node.point[0] - pt[0], node.point[1] - pt[1]) }))
        .filter((m) => m.d <= tolerancePx)
        .sort((x, y) => x.d - y.d);

      if (matches.length > 1 && Math.abs(matches[1].d - matches[0].d) < tolerancePx * 0.35) {
        rejectedAmbiguous.push({
          wallId: merged[wi].id,
          end,
          atPx: pt,
          candidateCount: matches.length,
          reason: "Multiple distinct corners lie at nearly equal distance within snap tolerance.",
        });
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
        snapAdjustments.push({
          wallId: w.id,
          end: ref.end,
          fromPx: orig,
          toPx: [node.point[0], node.point[1]],
          distancePx: Number(dist.toFixed(2)),
          reason: "corner_merge",
        });
      }
      if (ref.end === "a") {
        w.ax = node.point[0];
        w.ay = node.point[1];
      } else {
        w.bx = node.point[0];
        w.by = node.point[1];
      }
    }
  }

  // T-junction snapping: snap dangling endpoints onto crossing perpendicular wall segments within tolerance.
  for (let wi = 0; wi < merged.length; wi++) {
    const w = merged[wi];
    for (const end of ["a", "b"] as const) {
      const pt: Pt = end === "a" ? [w.ax, w.ay] : [w.bx, w.by];
      const degree = clusterNodes.find((n) => n.refs.some((r) => r.wallIdx === wi && r.end === end))?.count ?? 1;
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
        rejectedAmbiguous.push({
          wallId: w.id,
          end,
          atPx: pt,
          candidateCount: tHits.length,
          reason: "Multiple crossing walls lie at nearly equal distance for T-junction snap.",
        });
        continue;
      }
      if (tHits.length >= 1) {
        const best = tHits[0];
        snapAdjustments.push({
          wallId: w.id,
          end,
          fromPx: pt,
          toPx: best.q,
          distancePx: Number(best.dist.toFixed(2)),
          reason: "t_junction_snap",
        });
        if (end === "a") {
          w.ax = best.q[0];
          w.ay = best.q[1];
        } else {
          w.bx = best.q[0];
          w.by = best.q[1];
        }
      }
    }
  }

  // Build final junctions by grouping coincident final coordinates + T-junction attachments.
  const finalWalls: SnappedWallEdge[] = [];
  for (const w of merged) {
    if (Math.hypot(w.bx - w.ax, w.by - w.ay) < 4) continue;
    finalWalls.push({
      id: w.id,
      originalFrom: w.origA,
      originalTo: w.origB,
      from: [w.ax / (width - 1), w.ay / (height - 1)],
      to: [w.bx / (width - 1), w.by / (height - 1)],
      pxFrom: [Number(w.ax.toFixed(2)), Number(w.ay.toFixed(2))],
      pxTo: [Number(w.bx.toFixed(2)), Number(w.by.toFixed(2))],
      thicknessPx: w.thicknessPx,
      confidence: w.confidence,
      provenance: w.provenance,
      mergedFromIds: w.mergedFromIds,
    });
  }

  const jNodes: { pt: Pt; wallIds: Set<string>; tInteriorCount: number }[] = [];
  const addNode = (pt: Pt, wallId: string, tInterior = false) => {
    const hit = jNodes.find((n) => Math.hypot(n.pt[0] - pt[0], n.pt[1] - pt[1]) <= 2.5);
    if (hit) {
      hit.wallIds.add(wallId);
      if (tInterior) hit.tInteriorCount++;
    } else {
      jNodes.push({ pt: [pt[0], pt[1]], wallIds: new Set([wallId]), tInteriorCount: tInterior ? 1 : 0 });
    }
  };
  for (const w of finalWalls) {
    addNode(w.pxFrom, w.id);
    addNode(w.pxTo, w.id);
  }
  for (const node of jNodes) {
    for (const w of finalWalls) {
      if (node.wallIds.has(w.id)) continue;
      const proj = projectPointOnSegment(node.pt, w.pxFrom, w.pxTo);
      if (proj.t > 0.04 && proj.t < 0.96 && proj.dist <= 3.0) {
        node.wallIds.add(w.id);
        node.tInteriorCount++;
      }
    }
  }

  const junctions: WallJunction[] = jNodes.map((n, idx) => {
    const deg = n.wallIds.size + n.tInteriorCount;
    const kind: JunctionKind = n.wallIds.size === 1 ? "endpoint" : deg >= 4 ? "cross" : n.tInteriorCount > 0 ? "T" : "L";
    return {
      id: `junction-${idx + 1}`,
      point: [Number((n.pt[0] / (width - 1)).toFixed(4)), Number((n.pt[1] / (height - 1)).toFixed(4))],
      pxPoint: [Number(n.pt[0].toFixed(2)), Number(n.pt[1].toFixed(2))],
      kind,
      wallIds: [...n.wallIds].sort(),
    };
  });

  return {
    walls: finalWalls,
    junctions,
    snapAdjustments,
    rejectedAmbiguous,
    tolerancePx,
  };
}
