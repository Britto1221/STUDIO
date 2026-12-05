import type { ElementShape, Geometry, SketchModel } from "@/lib/vision/schemas";
import { distanceToSegment, pointInPolygon } from "./validate";
import type { ModelOperation } from "@/lib/model/operations";
import { wallLine } from "@/lib/vision/layout-svg";
import { wallPath } from "./wall-path";

// Compares the canonical model with the reviewed reference drawing. Everything here is deterministic.
// The comparison is scale-free: the reference is a drawing without a reliable scale, so the model and the
// reference are each normalised to their own bounding box, and only proportions, shape and placement are judged.
// Every finding says where its evidence comes from:
//   observed  - the reference drawing shows it
//   confirmed - the user confirmed the model element
//   inferred  - the model element was reasoned or assumed, not confirmed
//   proposed  - a change suggested by this check, not applied (see proposeCorrections)

type P = [number, number];
export type Basis = "observed" | "confirmed" | "inferred" | "proposed";

export type Finding = {
  kind: "missing_element" | "unsupported_wall" | "proportion" | "footprint" | "opening_unmatched" | "curve_not_preserved";
  label: string;
  detail: string;
  basis: Basis;
  elementId?: string;
};

export type VerificationReport = {
  metrics: {
    footprintIou: number | null;
    /** Model width-to-height ratio over the reference's, both in plan. 1 means the same proportions. */
    proportionRatio: number | null;
    /** Share of reference room outline samples that a model wall lies along. */
    wallCoverage: number | null;
    unsupportedWallShare: number | null;
    openingsMatched: number | null;
    stairsMatched: number | null;
  };
  findings: Finding[];
  notes: string[];
};

const TOLERANCE = 0.03;
const GRID = 64;
const STAIR = /stair|step|ramp/i;
const OPENING = /door|window|opening|glazing/i;

/** Reference outline in plan frame, exactly as buildingFromSketch places it: x across (times aspect), y up. */
function outlineOf(shape: ElementShape, aspect: number): P[] {
  const toPlan = ([x, y]: P): P => [x * aspect, 1 - y];
  if (shape.kind === "polygon" || shape.kind === "polyline" || shape.kind === "arc") return shape.points.map(toPlan);
  if ((shape.kind === "circle" || shape.kind === "ellipse") && shape.center && shape.radiusX) {
    // radiusX is a fraction of the image width; a circle is round in plan, an ellipse uses radiusY (a fraction of height).
    const rx = shape.radiusX * aspect;
    const ry = shape.kind === "circle" ? rx : (shape.radiusY ?? shape.radiusX);
    const [cx, cy] = toPlan(shape.center);
    return Array.from({ length: 32 }, (_, i) => {
      const t = (i / 32) * Math.PI * 2;
      return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)] as P;
    });
  }
  return [];
}

function bounds(points: P[]) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** A map from points to the unit square of the given bounding box. */
function unitMap(b: ReturnType<typeof bounds>) {
  const w = Math.max(b.maxX - b.minX, 1e-9), h = Math.max(b.maxY - b.minY, 1e-9);
  return (p: P): P => [(p[0] - b.minX) / w, (p[1] - b.minY) / h];
}

function unionContains(polygons: P[][], p: P) {
  return polygons.some((poly) => poly.length >= 3 && pointInPolygon(p, poly));
}

/** Intersection over union of two polygon unions, sampled on a grid in the unit square. */
function iou(a: P[][], b: P[][]) {
  let inter = 0, union = 0;
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
    const p: P = [(i + 0.5) / GRID, (j + 0.5) / GRID];
    const inA = unionContains(a, p), inB = unionContains(b, p);
    if (inA && inB) inter++;
    if (inA || inB) union++;
  }
  return union === 0 ? null : inter / union;
}

const edgesOf = (poly: P[]): [P, P][] => poly.map((p, i) => [p, poly[(i + 1) % poly.length]!] as [P, P]);

function sampleEdge(a: P, b: P, n = 8): P[] {
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as P);
}

function distanceToNearest(p: P, segments: [P, P][]) {
  let best = Infinity;
  for (const [a, b] of segments) best = Math.min(best, distanceToSegment(p, a, b));
  return best;
}

const basisOf = (provenance: string | undefined): Basis =>
  provenance === "confirmed" ? "confirmed" : provenance === "observed" ? "observed" : "inferred";

/**
 * Splits the reference into rooms, stairs and openings. A space the model builds as a slab is a room, whatever its
 * label says ("Stair block" can be a room). A stair label on a space with no slab is a stair. Shared by the
 * verifier and the overlay, so both read the reference the same way.
 */
function classifySpaces(model: Geometry, reference: SketchModel, aspect: number) {
  const items = reference.spaces.map((space) => ({ space, outline: outlineOf(space.shape, aspect) })).filter((item) => item.outline.length >= 3);
  const slabbed = new Set(model.slabs?.map((slab) => slab.spaceId) ?? []);
  const isStair = (space: { id: string; label: string }) => STAIR.test(`${space.id} ${space.label}`) && !slabbed.has(space.id);
  const rooms = items.filter((item) => !isStair(item.space) && !OPENING.test(`${item.space.id} ${item.space.label}`));
  const stairs = items.filter((item) => isStair(item.space));
  const openings = reference.spaces.filter((space) => OPENING.test(`${space.id} ${space.label} ${space.type}`));
  return { items, rooms, stairs, openings };
}

/**
 * Compares the model with the reference. Rooms and stairs are reference outlines; doors and windows are
 * reference openings; every model wall is judged by how far its sample points sit from the reference outlines.
 * Nothing is adjusted here.
 */
export function verifyAgainstReference(model: Geometry, reference: SketchModel, aspect: number): VerificationReport {
  const findings: Finding[] = [];
  const notes: string[] = ["These checks use the extracted geometry. Compare the redraw with the original drawing to confirm its fidelity."];
  const empty = { footprintIou: null, proportionRatio: null, wallCoverage: null, unsupportedWallShare: null, openingsMatched: null, stairsMatched: null };

  const layout = reference.layouts?.find((item) => item.imageIndex === 0);
  const traceAspect = layout?.aspect ?? aspect;
  const toPlan = ([x, y]: P): P => [x * traceAspect, 1 - y];
  const { rooms, stairs, openings } = classifySpaces(model, reference, traceAspect);
  if (rooms.length === 0) return { metrics: empty, findings, notes: ["The reference has no room outlines to compare with."] };

  // Model footprint: the slabs, with stairs as paths. Each side is normalised by its own bounds.
  const modelOutlines: P[][] = model.slabs?.length ? model.slabs.map((slab) => slab.outline) : [model.floor];
  // Both frames are the room outlines alone, so the two bounding boxes describe the same set of spaces.
  const modelFrame = modelOutlines.flat();
  const refFrame = rooms.flatMap((item) => item.outline);
  const refBounds = bounds(refFrame), modelBounds = bounds(modelFrame);
  const toRefUnit = unitMap(refBounds), toModelUnit = unitMap(modelBounds);

  const refAspect = (refBounds.maxX - refBounds.minX) / Math.max(refBounds.maxY - refBounds.minY, 1e-9);
  const modelAspect = (modelBounds.maxX - modelBounds.minX) / Math.max(modelBounds.maxY - modelBounds.minY, 1e-9);
  const proportionRatio = refAspect > 0 ? modelAspect / refAspect : null;
  const footprintIou = iou(modelOutlines.map((poly) => poly.map(toModelUnit)), rooms.map((item) => item.outline.map(toRefUnit)));
  if (proportionRatio !== null && Math.abs(Math.log(proportionRatio)) > Math.log(1.12)) {
    findings.push({ kind: "proportion", label: "Overall proportions", detail: `The model is ${proportionRatio.toFixed(2)} times as wide, relative to its height, as the reference.`, basis: "observed" });
  }
  if (footprintIou !== null && footprintIou < 0.8) {
    findings.push({ kind: "footprint", label: "Footprint", detail: `The footprint overlaps the reference outline by ${Math.round(footprintIou * 100)}%.`, basis: "observed" });
  }

  // Placement: model walls and reference outlines, each in its own unit square.
  const modelWalls = model.walls.map((wall) => {
    const points = wallPath(wall, model.units).points().map(toModelUnit);
    return { wall, segments: points.slice(1).map((p, i): [P, P] => [points[i], p]) };
  });
  const modelSegments = modelWalls.flatMap((w) => w.segments);
  const refSegments = layout
    ? layout.walls.flatMap((wall) => {
      const points = wallLine(wall, traceAspect).map((point) => toRefUnit(toPlan(point)));
      return points.slice(1).map((point, i): [P, P] => [points[i], point]);
    })
    : [...rooms, ...stairs].flatMap((item) => edgesOf(item.outline.map(toRefUnit)));

  let covered = 0, totalRefSamples = 0;
  for (const item of rooms) {
    const samples = edgesOf(item.outline.map(toRefUnit)).flatMap(([a, b]) => sampleEdge(a, b));
    const hit = samples.filter((p) => distanceToNearest(p, modelSegments) <= TOLERANCE).length;
    covered += hit;
    totalRefSamples += samples.length;
    if (samples.length && hit / samples.length < 0.5) {
      findings.push({ kind: "missing_element", label: item.space.label || item.space.id, detail: "The model has no wall along most of this outline.", basis: "observed" });
    }
  }
  const wallCoverage = totalRefSamples ? covered / totalRefSamples : null;

  let unsupported = 0;
  for (const { wall, segments } of modelWalls) {
    const samples = segments.flatMap(([a, b]) => sampleEdge(a, b, segments.length > 1 ? 1 : 8));
    const far = samples.filter((p) => distanceToNearest(p, refSegments) > TOLERANCE).length;
    if (far / samples.length >= 0.5) {
      unsupported++;
      findings.push({ kind: "unsupported_wall", label: wall.id, detail: "This wall is not along any outline in the reference.", basis: basisOf(wall.provenance), elementId: wall.id });
    }
  }
  const unsupportedWallShare = modelWalls.length ? unsupported / modelWalls.length : null;

  // Stairs: matched by id, because the reconstruction keeps the reference's own stair ids.
  let stairsMatched: number | null = null;
  if (stairs.length > 0) {
    stairsMatched = 0;
    for (const { space } of stairs) {
      if ((model.stairs ?? []).some((stair) => stair.id === space.id)) stairsMatched++;
      else findings.push({ kind: "missing_element", label: space.label || space.id, detail: "The reference shows stairs here and the model has none.", basis: "observed" });
    }
  }

  // Openings: each model opening must sit where a reference door or window is drawn.
  let openingsMatched: number | null = null;
  if (openings.length > 0 || layout?.openings.length) {
    const centres = layout ? layout.openings.map((opening) => toRefUnit(toPlan(opening.at))) : openings.map((space) => {
      const outline = outlineOf(space.shape, aspect);
      const b = bounds(outline.length ? outline : [[0, 0]]);
      return toRefUnit([(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]);
    });
    openingsMatched = 0;
    for (const opening of model.openings) {
      const wall = model.walls.find((w) => w.id === opening.wallId);
      if (!wall) continue;
      const path = wallPath(wall, model.units);
      const t = path.length ? (opening.offset + opening.width / 2) / path.length : 0;
      const planPoint = path.frame(t).point;
      const at = toModelUnit(planPoint);
      if (centres.some((c) => Math.hypot(c[0] - at[0], c[1] - at[1]) <= 0.08)) openingsMatched++;
      else findings.push({ kind: "opening_unmatched", label: opening.id, detail: "No opening in the reference is at this place on the wall.", basis: "inferred", elementId: opening.id });
    }
  } else {
    notes.push("The reference shows no labelled openings, so opening placement was not compared.");
  }

  // Curves: a reference curve must stay curved in the model, not collapse to a few straight sides.
  for (const { space } of rooms) {
    if (!["circle", "ellipse", "arc"].includes(space.shape.kind)) continue;
    const slab = model.slabs?.find((s) => s.spaceId === space.id);
    if (slab && slab.outline.length < 8) {
      findings.push({ kind: "curve_not_preserved", label: space.label || space.id, detail: `The reference curve is drawn with ${slab.outline.length} straight sides.`, basis: "inferred", elementId: slab.id });
    }
  }

  return {
    metrics: {
      footprintIou,
      proportionRatio: proportionRatio === null ? null : Number(proportionRatio.toFixed(3)),
      wallCoverage: wallCoverage === null ? null : Number(wallCoverage.toFixed(3)),
      unsupportedWallShare: unsupportedWallShare === null ? null : Number(unsupportedWallShare.toFixed(3)),
      openingsMatched,
      stairsMatched,
    },
    findings,
    notes,
  };
}

/**
 * Suggests, but never applies, operations for the findings that a single operation can address. A wall the
 * reference does not show is proposed for removal, with acknowledgement left out, so a confirmed wall still
 * needs the user's explicit agreement. Missing elements need the user, so they produce no proposal.
 */
export function proposeCorrections(findings: Finding[]): { finding: Finding; operation: ModelOperation }[] {
  return findings.flatMap((finding) => {
    if (finding.kind === "unsupported_wall" && finding.elementId) {
      const operation: ModelOperation = { kind: "remove_wall", wallId: finding.elementId };
      return [{ finding, operation }];
    }
    return [];
  });
}

export type OverlayShape = { id: string; label: string; points: P[]; flagged: boolean };
export type Overlay = {
  /** Reference outlines in the image frame: x to the right and y down, each from 0 to 1. */
  references: OverlayShape[];
  /** Model walls in the same frame. Flagged walls are the ones the check finds unsupported. */
  walls: { id: string; a: P; b: P; points?: P[]; flagged: boolean }[];
};

/**
 * The model and the reference drawn in one frame, for an overlay on the reference image. Each side is fitted to the
 * same room bounds the verifier compares, so what is drawn is what is judged. Flags come from a report of the same
 * model and only mark what the check found; nothing is changed here.
 */
export function overlayFor(model: Geometry, reference: SketchModel, aspect: number, report?: VerificationReport): Overlay {
  const { items, rooms } = classifySpaces(model, reference, aspect);
  const modelOutlines: P[][] = model.slabs?.length ? model.slabs.map((slab) => slab.outline) : [model.floor];
  const refBounds = bounds(rooms.flatMap((item) => item.outline));
  const modelBounds = bounds(modelOutlines.flat());
  const toModelUnit = unitMap(modelBounds);
  const w = Math.max(refBounds.maxX - refBounds.minX, 1e-9), h = Math.max(refBounds.maxY - refBounds.minY, 1e-9);
  // Inverse of the verifier's unit map: a unit point of the model's bounds back to plan coordinates of the reference.
  const modelToPlan = (p: P): P => {
    const [u, v] = toModelUnit(p);
    return [u * w + refBounds.minX, v * h + refBounds.minY];
  };
  // Plan coordinates are x times aspect across and 1 minus y up, so the image frame is the inverse of that.
  const toImage = ([x, y]: P): P => [x / aspect, 1 - y];
  const missing = new Set((report?.findings ?? []).filter((f) => f.kind === "missing_element").map((f) => f.label));
  const flaggedWalls = new Set((report?.findings ?? []).filter((f) => f.kind === "unsupported_wall" && f.elementId).map((f) => f.elementId as string));
  return {
    references: items.map(({ space, outline }) => {
      const label = space.label || space.id;
      return { id: space.id, label, points: outline.map(toImage), flagged: missing.has(label) };
    }),
    walls: model.walls.map((wall) => ({
      id: wall.id, a: toImage(modelToPlan(wall.a)), b: toImage(modelToPlan(wall.b)), flagged: flaggedWalls.has(wall.id),
      ...(wall.curveOffset ? { points: wallPath(wall, model.units).points().map((p) => toImage(modelToPlan(p))) } : {}),
    })),
  };
}
