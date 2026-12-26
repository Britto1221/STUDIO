import { z } from "zod";

// The layout of a plan reference as data (no Pascal import), so schemas, the 2D review and its SVG can use it
// without loading the room extraction. The functions that build a layout are in ./layout.

type P = [number, number];

export const LayoutConfidence = z.enum(["high", "medium", "low"]);
export const LayoutProvenance = z.enum(["observed", "inferred"]);
export const LayoutWallRole = z.enum(["exterior", "interior", "structural", "partition"]);
export const LayoutExcludedKind = z.enum([
  "furniture",
  "kitchen_counter",
  "ceiling_coffer",
  "sheet_border",
  "dimension_chain",
  "text_symbol",
  "schedule",
  "other",
]);
export const LayoutUnitBox = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
});

export const LayoutExcludedZone = z.object({
  kind: LayoutExcludedKind,
  region: LayoutUnitBox,
  confidence: LayoutConfidence,
  provenance: LayoutProvenance,
  note: z.string().max(160).optional(),
});

export const LayoutColumn = z.object({
  at: z.tuple([z.number(), z.number()]),
  shape: z.enum(["circle", "rect", "unknown"]),
  radiusNorm: z.number().positive().max(0.25).optional(),
  widthNorm: z.number().positive().max(0.25).optional(),
  heightNorm: z.number().positive().max(0.25).optional(),
  confidence: LayoutConfidence,
  provenance: LayoutProvenance,
  evidence: z.string().max(200).optional(),
});

export const LayoutSubPlanKind = z.enum([
  "floor_plan",
  "elevation",
  "section",
  "schedule",
  "detail",
  "legend",
  "other",
]);

export const LayoutSubPlan = z.object({
  id: z.string().trim().min(1).max(40),
  drawingKind: LayoutSubPlanKind.optional(),
  level: z.string().max(60),
  floorRank: z.number().int().min(-5).max(30).nullable().optional(),
  buildingId: z.string().trim().min(1).max(40).optional(),
  region: LayoutUnitBox.refine((b) => b.w > 0 && b.h > 0, "Sub-plan region must have positive width and height."),
  confidence: LayoutConfidence.optional(),
  provenance: LayoutProvenance.optional(),
  missingInformation: z.array(z.string().max(160)).max(8).optional(),
});

export const LayoutWall = z.object({
  a: z.tuple([z.number(), z.number()]),
  b: z.tuple([z.number(), z.number()]),
  through: z.tuple([z.number(), z.number()]).nullable(),
  outer: z.boolean(),
  role: LayoutWallRole.optional(),
  thicknessPx: z.number().positive().finite().nullable().optional(),
  confidence: LayoutConfidence.optional(),
  provenance: LayoutProvenance.optional(),
  boundaryPair: z.tuple([
    z.tuple([z.tuple([z.number(), z.number()]), z.tuple([z.number(), z.number()])]),
    z.tuple([z.tuple([z.number(), z.number()]), z.tuple([z.number(), z.number()])]),
  ]).optional(),
});
export const LayoutOval = z.object({ center: z.tuple([z.number(), z.number()]), rx: z.number().positive(), ry: z.number().positive() });
export const LayoutLabel = z.object({ text: z.string().max(120), at: z.tuple([z.number(), z.number()]), target: z.tuple([z.number(), z.number()]), arrow: z.boolean() });
export const LayoutOpening = z.object({
  kind: z.enum(["door", "window", "opening"]),
  at: z.tuple([z.number(), z.number()]),
  ends: z.tuple([z.tuple([z.number(), z.number()]), z.tuple([z.number(), z.number()])]).optional(),
  swing: z.enum(["in", "out", "double", "sliding", "unknown"]).optional(),
  tag: z.string().max(40).optional(),
  confidence: LayoutConfidence.optional(),
  provenance: LayoutProvenance.optional(),
});
export const LayoutStair = z.object({
  curved: z.boolean(),
  points: z.array(z.tuple([z.number(), z.number()])).min(2).max(40),
  entranceSteps: z.boolean().optional(),
  direction: z.enum(["up", "down", "unknown"]).optional(),
  treadCount: z.number().int().positive().max(200).nullable().optional(),
  landings: z.array(z.array(z.tuple([z.number(), z.number()])).min(3).max(24)).max(8).optional(),
  fromLevel: z.string().max(60).optional(),
  toLevel: z.string().max(60).optional(),
  confidence: LayoutConfidence.optional(),
  provenance: LayoutProvenance.optional(),
});
export const LayoutReading = z.object({
  walls: z.array(LayoutWall).max(800),
  ovals: z.array(LayoutOval).max(20),
  labels: z.array(LayoutLabel).max(80),
  openings: z.array(LayoutOpening).max(120),
  stairs: z.array(LayoutStair).max(30),
  columns: z.array(LayoutColumn).max(120).optional(),
  excludedZones: z.array(LayoutExcludedZone).max(120).optional(),
  subPlans: z.array(LayoutSubPlan).max(16).optional(),
});
export type LayoutReading = z.infer<typeof LayoutReading>;

export const LayoutRoom = z.object({
  id: z.string(),
  label: z.string().max(120).nullable(),
  /** Every label that points into this room, in reading order. More than one room name is an issue. */
  labels: z.array(z.string().max(120)).max(12),
  outline: z.array(z.tuple([z.number(), z.number()])).min(3).max(400),
  holes: z.array(z.array(z.tuple([z.number(), z.number()])).max(400)).max(12),
  wallIds: z.array(z.string()).max(800).optional(),
  /** Share of the drawing's enclosed area, for ordering and review. */
  share: z.number(),
});
export const LayoutGraphWall = z.object({
  id: z.string(),
  a: z.tuple([z.number(), z.number()]),
  b: z.tuple([z.number(), z.number()]),
  /**
   * Pascal's curveOffset (signed sagitta) in image-height units, the unit of Studio's plan frame (x × aspect, y):
   * in that frame the arc's midpoint is chordMidpoint − normal × bulge, with normal = (−dy, dx) / length.
   */
  bulge: z.number(),
  outer: z.boolean(),
  role: LayoutWallRole.optional(),
  thicknessPx: z.number().positive().finite().nullable().optional(),
  confidence: LayoutConfidence.optional(),
  provenance: LayoutProvenance.optional(),
});
export const LayoutIssue = z.object({
  kind: z.enum(["unnamed_room", "several_names", "label_outside", "open_end", "no_rooms", "stair_ambiguous"]),
  detail: z.string().max(300),
  at: z.tuple([z.number(), z.number()]).nullable(),
  roomId: z.string().nullable(),
});
export const PlanLayout = z.object({
  imageIndex: z.number().int().min(0),
  aspect: z.number().positive(),
  walls: z.array(LayoutGraphWall).max(800),
  rooms: z.array(LayoutRoom).max(120),
  openings: z.array(LayoutOpening.extend({ wallId: z.string().nullable() })).max(120),
  stairs: z.array(LayoutStair.extend({ roomId: z.string().nullable(), needsReview: z.boolean().optional() })).max(30),
  /** The labels as read, kept so a corrected reading can name the rooms again. */
  labels: z.array(LayoutLabel).max(80),
  issues: z.array(LayoutIssue).max(120),
  columns: z.array(LayoutColumn).max(120).optional(),
  excludedZones: z.array(LayoutExcludedZone).max(120).optional(),
  subPlans: z.array(LayoutSubPlan).max(16).optional(),
});
export type PlanLayout = z.infer<typeof PlanLayout>;
export type LayoutIssue = z.infer<typeof LayoutIssue>;

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const dot = (a: P, b: P) => a[0] * b[0] + a[1] * b[1];

/** Signed sagitta of the circular arc a → through → b, in Pascal's convention (midpoint = chordMid − normal × s). */
export function bulgeThrough(a: P, b: P, through: P): number {
  const chord = dist(a, b);
  if (chord < 1e-9) return 0;
  const n: P = [-(b[1] - a[1]) / chord, (b[0] - a[0]) / chord];
  // Circle through three points.
  const [ax, ay] = a, [bx, by] = b, [cx, cy] = through;
  const det = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(det) < 1e-9) return 0;
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / det;
  const uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / det;
  const r = Math.hypot(ax - ux, ay - uy);
  const mid: P = [(ax + bx) / 2, (ay + by) / 2];
  const side = Math.sign(dot(sub(through, mid), n)) || 1;
  const centreSide = dot(sub([ux, uy], mid), n);
  // The arc a → through → b is the minor arc when the centre is on the far side from `through`.
  const half = chord / 2;
  const s = Math.sign(centreSide) === side ? r + Math.sqrt(Math.max(0, r * r - half * half)) : r - Math.sqrt(Math.max(0, r * r - half * half));
  return -side * Math.min(s, half); // Pascal clamps |s| to half the chord (a semicircle).
}

/**
 * Points along a wall a → b with Pascal's signed sagitta, in one isotropic frame. A straight wall is its two ends.
 * The arc's midpoint is chordMid − normal × bulge with normal = (−dy, dx) / length.
 */
export function arcPoints(a: P, b: P, bulge: number, segments = 16): P[] {
  const chord = dist(a, b);
  if (!bulge || chord < 1e-9) return [a, b];
  const n: P = [-(b[1] - a[1]) / chord, (b[0] - a[0]) / chord];
  const m: P = [(a[0] + b[0]) / 2 - n[0] * bulge, (a[1] + b[1]) / 2 - n[1] * bulge];
  const s = Math.abs(bulge), half = chord / 2;
  const r = (half * half + s * s) / (2 * s);
  // The centre lies from the arc's midpoint back through the chord's midpoint, r away.
  const toMid: P = [(a[0] + b[0]) / 2 - m[0], (a[1] + b[1]) / 2 - m[1]];
  const k = Math.hypot(toMid[0], toMid[1]) || 1;
  const c: P = [m[0] + (toMid[0] / k) * r, m[1] + (toMid[1] / k) * r];
  const angle = (p: P) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  const t0 = angle(a), tm = angle(m);
  let t1 = angle(b);
  // Sweep from a to b through m.
  const norm = (t: number) => ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const ccw = norm(tm - t0) < norm(t1 - t0);
  t1 = ccw ? t0 + norm(t1 - t0) : t0 - norm(t0 - t1);
  return Array.from({ length: segments + 1 }, (_, i) => {
    const t = t0 + ((t1 - t0) * i) / segments;
    return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)] as P;
  });
}
