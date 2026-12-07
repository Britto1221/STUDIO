import type { ConstructionPlan } from "./construction-schema";
import type { Geometry } from "./schemas";
import polygon, { type MultiPolygon, type Polygon } from "polygon-clipping";
import { isSelfIntersecting, polygonArea, segLength } from "../geometry/validate";

type Point = [number, number];
type Mass = NonNullable<ConstructionPlan["masses"]>[number];
type Level = { id: string; name: string; base: number; height: number };
type Footprint = NonNullable<Geometry["footprints"]>[number];
type Slab = NonNullable<Geometry["slabs"]>[number];
type Segment = [Point, Point];

export const compiledMassId = (index: number, label: string) =>
  `mass-${index + 1}-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 22)}`;

/**
 * Compile the plan's masses (wings, interlocking blocks, terraces, cantilevers, voids and their roofs) into
 * ordinary walls, openings, floor plates and roof forms on the shared storey grid.
 */
export function compileMasses(masses: Mass[], context: {
  levels: Level[]; primary: MultiPolygon[]; slabThickness: number[];
  preservePrimary?: boolean;
  evidence: (id: string, sources?: number[]) => "observed" | "inferred" | "proposed";
  finish: (id: string, value?: Mass["finish"]) => void;
}) {
  const { levels } = context;
  const walls: Geometry["walls"] = [];
  const openings: Geometry["openings"] = [];
  const floors: Slab[] = [];
  const roofs: Slab[] = [];
  const forms: NonNullable<Geometry["forms"]> = [];
  const footprints: Footprint[] = [];
  const issues: string[] = [];
  const storeys = levels.map((level, index) => ({
    level, primary: context.primary[index], entries: [] as { mass: Mass; id: string; outline: Point[] }[],
    voids: [] as Point[][], boundary: [] as Segment[], claimed: [] as Segment[], occupied: [] as MultiPolygon,
  }));
  for (const [index, mass] of masses.entries()) {
    if (mass.from > mass.to || !levels[mass.to]) {
      issues.push(`Mass ${mass.label} needs storeys that exist (${mass.from + 1} to ${mass.to + 1}).`);
      continue;
    }
    if (mass.topWallHeight !== undefined && (mass.subtract || mass.topWallHeight > levels[mass.to].height)) {
      issues.push(`Mass ${mass.label} needs a top wall height within its final storey height.`);
      continue;
    }
    const edgeIndices = mass.facadeEdges?.map(({ edge }) => edge) ?? [];
    if (new Set(edgeIndices).size !== edgeIndices.length || edgeIndices.some((edge) => edge >= mass.outline.length)) {
      issues.push(`Mass ${mass.label} needs a unique façade treatment for each specified outline edge.`);
      continue;
    }
    const ring = orient(mass.outline);
    if (polygonArea(ring) < 4 || isSelfIntersecting(ring)) {
      issues.push(`Mass ${mass.label} needs a simple footprint of at least 4 m².`);
      continue;
    }
    const id = compiledMassId(index, mass.label);
    for (let i = mass.from; i <= mass.to; i++) {
      const inset = (mass.setback ?? 0) * (i - mass.from);
      const insetOutline = inset ? offsetPolygon(ring, -inset) : ring;
      if (polygonArea(insetOutline) < 2 || isSelfIntersecting(insetOutline) || insetOutline.some((p, j) => {
        const next = insetOutline[(j + 1) % insetOutline.length], original = ring[(j + 1) % ring.length];
        return (next[0] - p[0]) * (original[0] - ring[j][0]) + (next[1] - p[1]) * (original[1] - ring[j][1]) <= 0;
      })) {
        issues.push(`Mass ${mass.label} has an invalid setback at storey ${i + 1}.`);
        break;
      }
      const step = mass.plateStep;
      const n = i - mass.from;
      const theta = n * (step?.rotationDeg ?? 0) * Math.PI / 180;
      const c = Math.cos(theta), s = Math.sin(theta);
      const [px, py] = step?.pivot ?? [0, 0];
      const [dx, dy] = step?.shift ?? [0, 0];
      const outline = step && n ? insetOutline.map(([x, y]): Point => [
        px + (x - px) * c - (y - py) * s + n * dx,
        py + (x - px) * s + (y - py) * c + n * dy,
      ]) : insetOutline;
      storeys[i].entries.push({ mass, id, outline });
      if (mass.subtract) storeys[i].voids.push(outline);
    }
  }

  const exterior = (i: number, a: Point, b: Point, preserve = false) => {
    const { boundary, claimed } = storeys[i];
    const pieces: Segment[] = preserve ? [[a, b]] : boundaryPieces(a, b, boundary, claimed);
    claimed.push(...pieces);
    return pieces;
  };
  const joinsLowerWing = (i: number, a: Point, b: Point) => {
    const { entries, level } = storeys[i];
    return entries.some(({ mass, outline }) => i === mass.to && mass.topWallHeight !== undefined && mass.topWallHeight < level.height &&
      boundaryPieces(a, b, outline.map((p, j): Segment => [p, outline[(j + 1) % outline.length]]), []).length > 0);
  };
  for (const [i, storey] of storeys.entries()) {
    const { level, primary, entries, voids } = storey;
    primary.forEach(([outline, ...holes], index) => footprints.push({
      id: `${level.id}-footprint${index ? `-${index + 1}` : ""}`, outline,
      ...(holes.length ? { holes } : {}), base: level.base, height: level.height,
    }));
    const solids = entries.filter(({ mass }) => !mass.subtract);
    for (const { mass, outline } of solids) {
      if (i !== mass.to || mass.topWallHeight === undefined || mass.topWallHeight >= level.height) continue;
      if (primary.some((shape) => polygon.intersection([outline], shape).length) ||
          solids.some((other) => other.mass !== mass && touches(outline, [other.outline])) ||
          voids.some((ring) => touches(outline, [ring]))) {
        issues.push(`Lower outer mass ${mass.label} needs a separate or edge-adjoining volume without overlapping connected mass or void geometry.`);
      }
    }
    const occupied = polygon.union(primary, ...solids.map(({ outline }) => [outline]));
    storey.occupied = polygon.difference(occupied, ...voids.map((outline) => [outline]));
    storey.boundary = storey.occupied.flatMap((part) =>
      part.flatMap((ring) => ring.slice(1).map((point, index): Segment => [ring[index], point])));
    const seeds: Polygon[] = [...primary, ...solids.filter(({ mass, outline }) => mass.detached && i === 0
      || (i > 0 && polygon.intersection([outline], storeys[i - 1].occupied).length > 0))
      .map(({ outline }) => [outline])];
    const pending = solids.filter(({ outline }) => !seeds.some(([ring]) => ring === outline));
    for (let changed = true; changed && pending.length;) {
      changed = false;
      for (let j = pending.length - 1; j >= 0; j--) {
        if (!seeds.some((seed) => touches(pending[j].outline, seed))) continue;
        seeds.push([pending[j].outline]);
        pending.splice(j, 1);
        changed = true;
      }
    }
    for (const { mass } of pending) issues.push(`Mass ${mass.label} does not touch the building or a supported mass on storey ${i + 1}.`);
    if (voids.length && !pending.length) {
      const primaryParts = storey.occupied.filter((part) => polygon.intersection(part, primary).length);
      const disconnected = storey.occupied.some((part) => !primaryParts.includes(part)
        && !solids.some(({ mass, outline }) => mass.detached && polygon.intersection(part, [outline]).length)
        && !(i > 0 && polygon.intersection(part, storeys[i - 1].occupied).length));
      if (primaryParts.length > primary.length || (primary.length && !primaryParts.length) || disconnected) {
        issues.push(`Voids separate or remove the occupied envelope on storey ${i + 1}.`);
      }
    }
    for (const { mass, id, outline } of entries) {
      const floorId = `${id}-${i + 1}`;
      const height = i === mass.to ? mass.topWallHeight ?? level.height : level.height;
      footprints.push({ id: floorId, outline, base: level.base, height, ...(mass.subtract ? { void: true } : {}) });
      if (mass.subtract) continue;
      const slabId = `${floorId}-slab`;
      context.finish(slabId, mass.finish);
      floors.push({ id: slabId, spaceId: slabId, label: `${mass.label} floor plate, storey ${i + 1}`, outline,
        base: level.base, thickness: context.slabThickness[i] ?? 0.25, levelId: level.id, provenance: context.evidence(slabId, mass.visibleIn) });
      const top = level.base + height;
      const above = levels[i + 1];
      const roofId = `${id}-roof${i === mass.to ? "" : `-${i + 1}`}`;
      if (i === mass.to && (mass.roof === "barrel" || mass.roof === "shell")) {
        const rise = mass.rise ?? Math.min(8, Math.max(1.5, shortSide(outline) * 0.3));
        context.finish(`${roofId}-form`, mass.roofFinish);
        forms.push({ id: `${roofId}-form`, label: `${mass.label} ${mass.roof === "barrel" ? "barrel roof" : "shell roof"}`,
          role: mass.roof === "barrel" ? "vault" : "shell", kind: "loft", base: top, provenance: "proposed", smooth: true,
          profiles: curvedRoof(outline, rise, mass.roof === "shell") });
      } else if ((i < mass.to && (mass.setback || mass.plateStep)) || (i === mass.to && mass.roof !== "none")) {
        context.finish(roofId, mass.roofFinish);
        roofs.push({ id: roofId, spaceId: roofId, label: `${mass.label} ${i < mass.to ? "terrace" : "roof"}`, outline, holes: [],
          role: "roof", base: top, thickness: context.slabThickness[i + 1] ?? context.slabThickness[i],
          ...(above && Math.abs(above.base - top) < 1e-6 ? { levelId: above.id } : {}), provenance: "proposed" });
      }
    }
  }

  function buildWalls() {
    for (const [i, { level, entries }] of storeys.entries()) {
      for (const { mass, id, outline } of entries) outline.forEach((a, edge) => {
        const height = i === mass.to ? mass.topWallHeight ?? level.height : level.height;
        const b = outline[(edge + 1) % outline.length];
        const pieces = exterior(i, a, b);
        const sourceEdge = polygonArea(mass.outline) < 0 ? (outline.length * 2 - 2 - edge) % outline.length : edge;
        const treatment = mass.facadeEdges?.find(({ edge }) => edge === sourceEdge);
        const glazed = treatment?.glazed ?? mass.glazed;
        const entry = i === mass.from && mass.entryEdge === sourceEdge
          ? pieces.reduce((best, [p, q], k) => segLength(p, q) > (best < 0 ? 2.5 : segLength(...pieces[best])) ? k : best, -1)
          : -1;
        pieces.forEach(([pa, pb], k) => {
          const wallId = `${id}-${i + 1}-${edge + 1}${k ? `-${k + 1}` : ""}`;
          context.finish(wallId, treatment?.finish ?? mass.finish);
          walls.push({ id: wallId, a: pa, b: pb, base: level.base, height, thickness: mass.thickness ?? 0.3,
            glazed, levelId: level.id, provenance: context.evidence(wallId, mass.visibleIn) });
          if (k === entry) {
            const width = Math.min(2.4, segLength(pa, pb) - 0.6);
            openings.push({ id: `${wallId}-entry`, wallId, kind: "door", width, height: Math.min(2.8, height - 0.3),
              offset: (segLength(pa, pb) - width) / 2, sill: 0, assembly: "glazed", levelId: level.id, provenance: "proposed" });
          } else if (!glazed && treatment?.pattern !== "blank") openings.push(...bays(wallId, pa, pb, { ...level, height }, mass, treatment?.pattern === "paired"));
        });
      });
    }
  }

  function plates(primary: Slab[], mainRoof?: Slab) {
    const occupied = new Map<number, MultiPolygon>();
    return [...primary, ...floors, ...(mainRoof ? [mainRoof] : []), ...roofs].flatMap((slab, index) => {
      const datum = Math.round(slab.base * 1e6);
      const earlier = occupied.get(datum) ?? [];
      const below = storeys.find(({ level }) => Math.abs(level.base + level.height - slab.base) < 1e-6);
      const at = storeys.find(({ level }) => Math.abs(level.base - slab.base) < 1e-6);
      const cuts = (index < primary.length + floors.length ? at?.voids : below?.voids) ?? [];
      const shape = [slab.outline, ...(slab.holes ?? [])];
      const preserved = context.preservePrimary && index < primary.length;
      if ((preserved || slab.provenance === "observed" || slab.provenance === "confirmed")
        && cuts.some((ring) => polygon.intersection(shape, [ring]).length)) {
        issues.push(`A proposed void cuts the referenced plate ${slab.label}.`);
      }
      if (preserved) {
        occupied.set(datum, polygon.union(earlier, shape));
        return [slab];
      }
      const pieces = polygon.difference(shape, earlier, ...cuts.map((ring) => [ring]));
      if (pieces.length) occupied.set(datum, polygon.union(earlier, pieces));
      return pieces.map(([outline, ...holes], k) => ({
        ...slab, id: k ? `${slab.id}-${k + 1}` : slab.id, outline: outline.slice(0, -1), holes: holes.map((ring) => ring.slice(0, -1)),
      }));
    });
  }
  return { walls, openings, forms, footprints, issues, exterior, joinsLowerWing, buildWalls, plates };
}

/** Windows on a regular bay rhythm along a wall piece, centred on it. */
function bays(wallId: string, a: Point, b: Point, level: Level, mass: Mass, paired: boolean): Geometry["openings"] {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const bay = mass.bay ?? 3.6;
  const width = Math.min(mass.window?.width ?? 1.4, bay * (paired ? 0.32 : 0.7));
  const height = Math.min(mass.window?.height ?? level.height * 0.55, level.height - 0.6);
  const sill = Math.min(mass.window?.sill ?? 0.9, level.height - height - 0.3);
  const count = Math.floor((length - 0.8) / bay);
  if (count < 1 || height <= 0.4 || sill < 0) return [];
  const start = (length - count * bay) / 2;
  const positions = paired ? [0.27, 0.73] : [0.5];
  return Array.from({ length: count }, (_, k) => positions.map((position, j) => ({
    id: `${wallId}-opening-${k * positions.length + j + 1}`, wallId, kind: "window" as const, width, height, sill,
    offset: start + (k + position) * bay - width / 2, levelId: level.id, provenance: "proposed" as const,
  }))).flat();
}

/** Counter-clockwise ring. */
function orient(ring: Point[]): Point[] {
  return polygonArea(ring) < 0 ? [...ring].reverse() : ring;
}

/** Offset a counter-clockwise simple polygon (negative: inwards) by moving each edge and meeting neighbours. */
export function offsetPolygon(ring: Point[], distance: number): Point[] {
  const n = ring.length;
  const lines = ring.map((a, i) => {
    const b = ring[(i + 1) % n];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; // outward normal of a CCW ring
    return { a: [a[0] + nx * distance, a[1] + ny * distance] as Point, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as Point };
  });
  return lines.map((line, i) => {
    const prev = lines[(i + n - 1) % n];
    const cross = prev.d[0] * line.d[1] - prev.d[1] * line.d[0];
    if (Math.abs(cross) < 1e-9) return line.a;
    const t = ((line.a[0] - prev.a[0]) * line.d[1] - (line.a[1] - prev.a[1]) * line.d[0]) / cross;
    return [prev.a[0] + prev.d[0] * t, prev.a[1] + prev.d[1] * t] as Point;
  });
}

export function touches(a: Point[], b: Polygon) {
  const edges = b.flatMap((ring) => ring.map((p, i): Segment => [p, ring[(i + 1) % ring.length]]));
  return polygon.intersection([a], b).length > 0
    || a.some((p, i) => boundaryPieces(p, a[(i + 1) % a.length], edges, []).some(([x, y]) => segLength(x, y) >= 0.3));
}

/** The intervals on a source edge that belong to the occupied envelope and have no earlier owner. */
function boundaryPieces(a: Point, b: Point, boundary: Segment[], claimed: Segment[]): Segment[] {
  const length = segLength(a, b);
  if (length < 1e-6) return [];
  const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
  const epsilon = 1e-6;
  const intervals = (edges: Segment[]) => edges.flatMap(([p, q]) => {
    const offLine = ([x, y]: Point) => Math.abs((x - a[0]) * uy - (y - a[1]) * ux) > epsilon;
    if (offLine(p) || offLine(q)) return [];
    const project = ([x, y]: Point) => (x - a[0]) * ux + (y - a[1]) * uy;
    const start = Math.max(0, Math.min(project(p), project(q))), end = Math.min(length, Math.max(project(p), project(q)));
    return end - start > epsilon ? [[start, end]] : [];
  });
  const allowed = intervals(boundary), taken = intervals(claimed);
  const stops = [...new Set([...allowed, ...taken].flat())].sort((x, y) => x - y);
  const ranges: number[][] = [];
  for (let i = 1; i < stops.length; i++) {
    const start = stops[i - 1], end = stops[i], mid = (start + end) / 2;
    if (end - start <= epsilon || !allowed.some(([lo, hi]) => lo <= mid && mid <= hi)
      || taken.some(([lo, hi]) => lo <= mid && mid <= hi)) continue;
    const last = ranges.at(-1);
    if (last && start - last[1] <= epsilon) last[1] = end;
    else ranges.push([start, end]);
  }
  const at = (t: number): Point => [a[0] + t * ux, a[1] + t * uy];
  return ranges.map(([start, end]) => [at(start), at(end)]);
}

function shortSide(ring: Point[]) {
  const xs = ring.map(([x]) => x), ys = ring.map(([, y]) => y);
  return Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

/**
 * A continuous curved roof as loft profiles over the roof outline: each profile is the outline drawn in towards
 * the long axis (barrel) or towards the centre (shell) on an elliptical section, so the ruled surface between
 * them follows a smooth curve from eaves to crown.
 */
function curvedRoof(ring: Point[], rise: number, shell: boolean) {
  const xs = ring.map(([x]) => x), ys = ring.map(([, y]) => y);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const alongX = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
  const steps = [0, 0.38, 0.68, 0.88, 0.985];
  return steps.map((s) => {
    const shrink = Math.max(0.04, Math.sqrt(1 - s * s));
    return {
      elevation: rise * s,
      outline: ring.map(([x, y]): Point => shell
        ? [cx + (x - cx) * shrink, cy + (y - cy) * shrink]
        : alongX ? [x, cy + (y - cy) * shrink] : [cx + (x - cx) * shrink, y]),
    };
  });
}
