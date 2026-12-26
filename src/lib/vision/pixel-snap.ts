import type { LayoutReading } from "./layout-schema";

type Pt = [number, number];
type WallEntry = LayoutReading["walls"][number];
type ExcludedZoneEntry = NonNullable<LayoutReading["excludedZones"]>[number];

export type SupportingWallCandidate = {
  id: string;
  from: Pt;
  to: Pt;
  confidence: "high" | "medium" | "low";
  thicknessPx?: number | null;
};

export type AssociationOutcome = "matched" | "ambiguous" | "rejected" | "no_evidence";

export type WallAssociation = {
  wallIndex: number;
  originalWall: WallEntry;
  outcome: AssociationOutcome;
  candidateId: string | null;
  perpDistanceNorm: number | null;
  overlapRatio: number | null;
  angleDiffDeg: number | null;
  confidence: "high" | "medium" | "low";
  excludedPenalty: boolean;
  rejectionReason: string | null;
};

export type PixelSnapResult = {
  reading: LayoutReading;
  associations: WallAssociation[];
  snappedCount: number;
  ambiguousCount: number;
  rejectedCount: number;
  noEvidenceCount: number;
  maxDisplacementNorm: number;
};

/**
 * Centrally defined, conservative thresholds for Phase 3 pixel alignment.
 * Gemini remains semantic authority; OpenCV evidence only nudges perpendicular wall position
 * within tight bounds and never alters wall topology, openings, or excluded regions.
 */
export const PIXEL_SNAP_CONFIG = {
  maxAngleDiffDeg: 6,
  maxPerpDistanceNorm: 0.015,
  minLongitudinalOverlapRatio: 0.45,
  minCandidateLengthRatio: 0.30,
  maxDisplacementNorm: 0.015,
  ambiguityDeltaNorm: 0.003,
} as const;

function pointInBox(p: Pt, box: ExcludedZoneEntry["region"]): boolean {
  return p[0] >= box.x && p[0] <= box.x + box.w && p[1] >= box.y && p[1] <= box.y + box.h;
}

function segmentExcludedZoneOverlap(
  a: Pt,
  b: Pt,
  zones: ExcludedZoneEntry[] | undefined,
): { highBlocked: boolean; lowPenalty: boolean } {
  if (!zones?.length) return { highBlocked: false, lowPenalty: false };
  let highBlocked = false;
  let lowPenalty = false;
  const samples = 5;
  for (const zone of zones) {
    let hit = false;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (pointInBox(p, zone.region)) {
        hit = true;
        break;
      }
    }
    if (!hit) continue;
    if (zone.confidence === "high") highBlocked = true;
    else lowPenalty = true;
  }
  return { highBlocked, lowPenalty };
}

function angleDiffDeg(a1: Pt, b1: Pt, a2: Pt, b2: Pt): number {
  const ang1 = Math.atan2(b1[1] - a1[1], b1[0] - a1[0]);
  const ang2 = Math.atan2(b2[1] - a2[1], b2[0] - a2[0]);
  let diff = Math.abs((ang1 - ang2) * (180 / Math.PI)) % 180;
  if (diff > 90) diff = 180 - diff;
  return diff;
}

/**
 * Phase 3A & 3B: Associates each straight Gemini wall with compatible OpenCV supporting candidates,
 * enforcing orientation, longitudinal overlap, length ratio, perpendicular distance, and excluded-zone rules.
 */
export function associateWallEvidence(
  reading: LayoutReading,
  candidates: SupportingWallCandidate[],
  options?: { protectedWallIndexes?: Set<number>; config?: Partial<typeof PIXEL_SNAP_CONFIG> },
): WallAssociation[] {
  const cfg = { ...PIXEL_SNAP_CONFIG, ...options?.config };
  const protectedIdx = options?.protectedWallIndexes;

  return reading.walls.map((wall, wallIndex): WallAssociation => {
    if (protectedIdx?.has(wallIndex)) {
      return {
        wallIndex,
        originalWall: wall,
        outcome: "rejected",
        candidateId: null,
        perpDistanceNorm: null,
        overlapRatio: null,
        angleDiffDeg: null,
        confidence: wall.confidence ?? "medium",
        excludedPenalty: false,
        rejectionReason: "protected_wall",
      };
    }
    if (wall.through !== null) {
      return {
        wallIndex,
        originalWall: wall,
        outcome: "no_evidence",
        candidateId: null,
        perpDistanceNorm: null,
        overlapRatio: null,
        angleDiffDeg: null,
        confidence: wall.confidence ?? "medium",
        excludedPenalty: false,
        rejectionReason: "curved_wall_preserved",
      };
    }

    const wallLen = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    if (wallLen < 1e-6 || candidates.length === 0) {
      return {
        wallIndex,
        originalWall: wall,
        outcome: "no_evidence",
        candidateId: null,
        perpDistanceNorm: null,
        overlapRatio: null,
        angleDiffDeg: null,
        confidence: wall.confidence ?? "medium",
        excludedPenalty: false,
        rejectionReason: null,
      };
    }

    const ux = (wall.b[0] - wall.a[0]) / wallLen;
    const uy = (wall.b[1] - wall.a[1]) / wallLen;

    // If the Gemini wall itself crosses a high-confidence excluded zone, never snap it.
    const wallZone = segmentExcludedZoneOverlap(wall.a, wall.b, reading.excludedZones);
    if (wallZone.highBlocked) {
      return {
        wallIndex,
        originalWall: wall,
        outcome: "rejected",
        candidateId: null,
        perpDistanceNorm: null,
        overlapRatio: null,
        angleDiffDeg: null,
        confidence: "low",
        excludedPenalty: true,
        rejectionReason: "wall_in_excluded_zone",
      };
    }

    type Scored = {
      cand: SupportingWallCandidate;
      perpDist: number;
      signedPerp: number;
      overlapRatio: number;
      angDiff: number;
      lowPenalty: boolean;
      score: number;
    };
    const compatible: Scored[] = [];
    let bestRejectedReason: string | null = null;

    for (const cand of candidates) {
      if (cand.confidence === "low") {
        bestRejectedReason ??= "low_candidate_confidence";
        continue;
      }
      const candLen = Math.hypot(cand.to[0] - cand.from[0], cand.to[1] - cand.from[1]);
      if (candLen < wallLen * cfg.minCandidateLengthRatio) {
        bestRejectedReason ??= "candidate_too_short";
        continue;
      }
      const angDiff = angleDiffDeg(wall.a, wall.b, cand.from, cand.to);
      if (angDiff > cfg.maxAngleDiffDeg) {
        bestRejectedReason ??= "orientation_mismatch";
        continue;
      }

      const dx1 = cand.from[0] - wall.a[0];
      const dy1 = cand.from[1] - wall.a[1];
      const dx2 = cand.to[0] - wall.a[0];
      const dy2 = cand.to[1] - wall.a[1];
      const p1 = -uy * dx1 + ux * dy1;
      const p2 = -uy * dx2 + ux * dy2;
      if (Math.abs(p1 - p2) > cfg.maxPerpDistanceNorm * 0.7) {
        bestRejectedReason ??= "diverging_candidate";
        continue;
      }
      const signedPerp = (p1 + p2) / 2;
      const perpDist = Math.abs(signedPerp);
      const t1 = ux * dx1 + uy * dy1;
      const t2 = ux * dx2 + uy * dy2;
      const lo = Math.min(t1, t2);
      const hi = Math.max(t1, t2);
      const overlap = Math.min(wallLen, hi) - Math.max(0, lo);
      const overlapRatio = overlap / wallLen;

      // Ignore distant unrelated candidates on the opposite side of the drawing.
      if (perpDist > cfg.maxPerpDistanceNorm * 4 || overlapRatio <= 0) {
        continue;
      }

      if (perpDist > cfg.maxPerpDistanceNorm) {
        bestRejectedReason ??= "excessive_perp_distance";
        continue;
      }

      if (overlapRatio < cfg.minLongitudinalOverlapRatio) {
        bestRejectedReason ??= "insufficient_overlap";
        continue;
      }

      const candZone = segmentExcludedZoneOverlap(cand.from, cand.to, reading.excludedZones);
      if (candZone.highBlocked) {
        bestRejectedReason = "excluded_zone_high_confidence";
        continue;
      }

      const score = perpDist + (candZone.lowPenalty ? 0.002 : 0) + (cand.confidence === "medium" ? 0.001 : 0);
      compatible.push({
        cand,
        perpDist,
        signedPerp,
        overlapRatio,
        angDiff,
        lowPenalty: candZone.lowPenalty || wallZone.lowPenalty,
        score,
      });
    }

    if (compatible.length === 0) {
      return {
        wallIndex,
        originalWall: wall,
        outcome: bestRejectedReason ? "rejected" : "no_evidence",
        candidateId: null,
        perpDistanceNorm: null,
        overlapRatio: null,
        angleDiffDeg: null,
        confidence: wall.confidence ?? "medium",
        excludedPenalty: bestRejectedReason === "excluded_zone_high_confidence",
        rejectionReason: bestRejectedReason,
      };
    }

    compatible.sort((x, y) => x.score - y.score);
    if (compatible.length > 1 && Math.abs(compatible[1].score - compatible[0].score) <= cfg.ambiguityDeltaNorm) {
      return {
        wallIndex,
        originalWall: wall,
        outcome: "ambiguous",
        candidateId: compatible[0].cand.id,
        perpDistanceNorm: Number(compatible[0].perpDist.toFixed(5)),
        overlapRatio: Number(compatible[0].overlapRatio.toFixed(3)),
        angleDiffDeg: Number(compatible[0].angDiff.toFixed(2)),
        confidence: "low",
        excludedPenalty: compatible[0].lowPenalty,
        rejectionReason: "multiple_competing_candidates",
      };
    }

    const best = compatible[0];
    const conf = best.lowPenalty ? "low" : best.cand.confidence === "high" ? "high" : "medium";
    return {
      wallIndex,
      originalWall: wall,
      outcome: "matched",
      candidateId: best.cand.id,
      perpDistanceNorm: Number(best.perpDist.toFixed(5)),
      overlapRatio: Number(best.overlapRatio.toFixed(3)),
      angleDiffDeg: Number(best.angDiff.toFixed(2)),
      confidence: conf,
      excludedPenalty: best.lowPenalty,
      rejectionReason: null,
    };
  });
}

/**
 * Phase 3C: Conservatively snaps matched straight Gemini walls perpendicular to their axis onto
 * verified supporting OpenCV evidence, preserving provenance, topology, and excluded zones.
 */
export function snapLayoutToEvidence(
  reading: LayoutReading,
  candidates: SupportingWallCandidate[],
  options?: { protectedWallIndexes?: Set<number>; config?: Partial<typeof PIXEL_SNAP_CONFIG> },
): PixelSnapResult {
  const cfg = { ...PIXEL_SNAP_CONFIG, ...options?.config };
  const associations = associateWallEvidence(reading, candidates, options);
  const candMap = new Map(candidates.map((c) => [c.id, c]));

  let snappedCount = 0;
  let ambiguousCount = 0;
  let rejectedCount = 0;
  let noEvidenceCount = 0;
  let maxDisplacementNorm = 0;

  const walls = reading.walls.map((wall, idx): WallEntry => {
    const assoc = associations[idx];
    if (assoc.outcome === "ambiguous") { ambiguousCount++; return wall; }
    if (assoc.outcome === "rejected") { rejectedCount++; return wall; }
    if (assoc.outcome === "no_evidence") { noEvidenceCount++; return wall; }

    // Never snap if excluded-zone penalty reduced alignment confidence to low.
    if (assoc.excludedPenalty && assoc.confidence === "low") {
      return wall;
    }

    const cand = assoc.candidateId ? candMap.get(assoc.candidateId) : undefined;
    if (!cand) return wall;

    const wallLen = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    const ux = (wall.b[0] - wall.a[0]) / wallLen;
    const uy = (wall.b[1] - wall.a[1]) / wallLen;
    const nx = -uy;
    const ny = ux;
    const p1 = nx * (cand.from[0] - wall.a[0]) + ny * (cand.from[1] - wall.a[1]);
    const p2 = nx * (cand.to[0] - wall.a[0]) + ny * (cand.to[1] - wall.a[1]);
    const shift = (p1 + p2) / 2;

    if (Math.abs(shift) > cfg.maxDisplacementNorm || Math.abs(shift) < 1e-5) {
      return wall;
    }

    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
    const newA: Pt = [clamp01(wall.a[0] + nx * shift), clamp01(wall.a[1] + ny * shift)];
    const newB: Pt = [clamp01(wall.b[0] + nx * shift), clamp01(wall.b[1] + ny * shift)];

    snappedCount++;
    maxDisplacementNorm = Math.max(maxDisplacementNorm, Math.abs(shift));

    return {
      ...wall,
      a: newA,
      b: newB,
      ...(wall.thicknessPx === undefined && cand.thicknessPx && cand.confidence === "high"
        ? { thicknessPx: cand.thicknessPx }
        : {}),
    };
  });

  return {
    reading: { ...reading, walls },
    associations,
    snappedCount,
    ambiguousCount,
    rejectedCount,
    noEvidenceCount,
    maxDisplacementNorm: Number(maxDisplacementNorm.toFixed(5)),
  };
}
