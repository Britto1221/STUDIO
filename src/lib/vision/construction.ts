import { Form, resolveLoftProfiles } from "../geometry/form-schema";
import { componentFromWire, scaleComponent } from "../geometry/component-schema";
import { COMPONENT_ROLE, formTop } from "../geometry/form-stack";
import { registerPlan, type BuildingResult } from "../geometry/building";
import { distanceToSegment, isSelfIntersecting, pointInPolygon, polygonArea, segLength, segmentInsideRing, validateGeometry } from "../geometry/validate";
import { wallPath } from "../geometry/wall-path";
import { roomBoundary, roomOverlap, siteAreaFits } from "../geometry/room-boundary";
import { exteriorSide } from "../geometry/exterior-side";
import { composeInteriors } from "../geometry/interior-layout";
import { materialColour, MATERIAL_NAMES, type MaterialName } from "../model/materials";
import { confirmedStoreyHeight } from "./answers";
import { Geometry, type SpecFact } from "./schemas";
import type { ConstructionPlan } from "./construction-schema";
import type { SpatialProgram } from "./spatial-program";
import { expandConcept } from "../architecture/knowledge";
import { critiqueFacade } from "../architecture/assess";
import { FacadeSpec, FUNCTIONAL_FACADE } from "../geometry/facade-schema";
import { developElevations, perimeterEdges, sideOf } from "./develop";
import { compiledMassId, compileMasses, offsetPolygon, touches } from "./massing";
import { EditableMass, massFingerprint } from "../model/mass-schema";
import { expandAssemblyPrograms } from "./assembly-program";
import polygon from "polygon-clipping";
import { galleryParts } from "./gallery";

type Result = { geometry: Geometry; issues: string[] } | { geometry: null; issues: string[] };
type Point = Geometry["floor"][number];

function across(a: Point, b: Point, distance: number, lateral: number): Point {
  const length = segLength(a, b), dx = (b[0] - a[0]) / length, dy = (b[1] - a[1]) / length;
  return [b[0] + distance * dx - lateral * dy, b[1] + distance * dy + lateral * dx];
}

function fitsLanding(a: Point, b: Point, width: number, ring: Point[], holes?: Point[][]) {
  return [0.001, 0.15].every((d) => segmentInsideRing(across(a, b, d, -width / 2), across(a, b, d, width / 2), ring, 1e-6, holes));
}

function flightOpening(a: Point, b: Point, width: number, rise: number, slab: NonNullable<Geometry["slabs"]>[number]) {
  const steps = Math.max(3, Math.min(40, Math.round(rise / 0.17)));
  const tread = segLength(a, b) / steps;
  const clearSteps = Math.ceil((2.1 + slab.thickness) * steps / rise);
  if (tread < 0.23 || rise / steps > 0.2 || clearSteps >= steps || slab.holes?.length) return;
  const half = width / 2 + 0.05, start = -clearSteps * tread - 0.01;
  const cut = [across(a, b, start, -half), across(a, b, 0.01, -half), across(a, b, 0.01, half), across(a, b, start, half)];
  if (cut.every((p, i) => segmentInsideRing(p, cut[(i + 1) % 4], slab.outline, 1e-7) &&
    slab.outline.every((v, j) => distanceToSegment(p, v, slab.outline[(j + 1) % slab.outline.length]) > 0.05 &&
      distanceToSegment(v, p, cut[(i + 1) % 4]) > 0.05))) return cut;
}

// Only correct small rounding gaps along the final line of travel. Never translate
// the whole flight or infer a new direction. Reject corners and multiple possible hosts.
function landingPoint(a: Point, b: Point, width: number, ring: Point[], holes?: Point[][]): Point | undefined {
  if (pointInPolygon(a, ring)) return;
  const forward = across(a, b, 1, 0);
  const dx = forward[0] - b[0], dy = forward[1] - b[1];
  const hits: Point[] = [];
  for (const [i, p] of ring.entries()) {
    const q = ring[(i + 1) % ring.length];
    const ex = q[0] - p[0], ey = q[1] - p[1], len = Math.hypot(ex, ey);
    const cross = dx * ey - dy * ex;
    if (!len || Math.abs(cross) < len * 0.999999) continue;
    const gap = ((p[0] - b[0]) * ey - (p[1] - b[1]) * ex) / cross;
    if (Math.abs(gap) > 0.12 || segLength(a, b) + gap <= 0.01) continue;
    const end = Math.abs(gap) < 1e-8 ? b : across(a, b, gap, 0);
    if (distanceToSegment(end, p, q) > 1e-6 || Math.min(segLength(p, end), segLength(q, end)) < width / 2 - 1e-6) continue;
    if (fitsLanding(a, end, width, ring, holes)) hits.push(end);
  }
  return hits.length === 1 ? hits[0] : undefined;
}

/** Compile one proposed building in dependency order. No mutation or partial model escapes validation. */
export function compileConstruction(input: ConstructionPlan, sourceCount: number, facts: SpecFact[] = [], program?: SpatialProgram): Result {
  const issues: string[] = [];
  const levelsWithoutRepeatedEndpoints = input.levels.map((level) => {
    const last = level.perimeter.at(-1);
    return last && level.perimeter.length > 3 && !last.openings?.length && segLength(level.perimeter[0].at, last.at) < 1e-9
      ? { ...level, perimeter: level.perimeter.slice(0, -1) } : level;
  });
  input = { ...input, levels: levelsWithoutRepeatedEndpoints };
  // Named library elements become ordinary components, and the undrawn sides are developed from the front.
  const named = (input.concepts ?? []).flatMap((use) => {
    const expanded = expandConcept(use as Parameters<typeof expandConcept>[0]);
    if (!expanded.ok) { issues.push(expanded.message); return []; }
    return expanded.components as NonNullable<ConstructionPlan["components"]>;
  });
  const { plan, developed, fromPrecedent, precedents } = developElevations(named.length ? { ...input, components: [...(input.components ?? []), ...named] } : input);
  const fail = (...messages: string[]): Result => ({ geometry: null, issues: [...issues, ...messages] });
  const references = new Map(plan.references.map((item) => [item.source, item]));
  if (references.size !== plan.references.length || plan.references.some(({ source }) => source >= sourceCount)) {
    return fail("The construction plan contains a duplicate or unavailable reference.");
  }
  if ((plan.referenceIntent === "reconstruction" || (sourceCount && !plan.referenceIntent)) && !plan.references.some(({ role }) => role === "geometry")) {
    return fail("Identify at least one reference that supports the building geometry.");
  }
  for (const feature of plan.referenceFeatures ?? []) {
    const reference = references.get(feature.source);
    if (!reference || reference.role === "appearance") {
      return fail(`Reference feature "${feature.label}" needs an available geometry or detail reference.`);
    }
    if (feature.level !== undefined && feature.level >= plan.levels.length) {
      return fail(`Reference feature "${feature.label}" refers to an unavailable storey.`);
    }
  }
  const links: NonNullable<Geometry["sourceLinks"]> = [];
  const uncertainty: NonNullable<Geometry["uncertainty"]> = [];
  const elementMaterials: NonNullable<Geometry["elementMaterials"]> = [];
  const finish = (elementId: string, value?: { material: string; color?: string }) => {
    if (!value) return;
    const mat = (MATERIAL_NAMES as readonly string[]).includes(value.material) ? value.material as MaterialName : "plaster";
    elementMaterials.push({ elementId, material: mat, color: value.color ?? materialColour(mat) });
  };
  const evidence = (id: string, sources: number[] = []) => {
    const valid = [...new Set(sources)].filter((source) => {
      const reference = references.get(source);
      if (reference && reference.role !== "appearance") return true;
      issues.push(`${id} claims geometry from unavailable or appearance-only reference ${source + 1}.`);
      return false;
    });
    valid.forEach((source) => links.push({ elementId: id, source, note: "Visible feature; model dimensions are estimated." }));
    uncertainty.push({ elementId: id, level: valid.length ? "medium" : "high", reason: valid.length
      ? "Feature read from the reference; position and dimensions are estimates."
      : "Proposed from the architectural context; no direct reference was identified." });
    return valid.length ? "observed" as const : sourceCount ? "inferred" as const : "proposed" as const;
  };

  const floorCount = facts.find((fact) => fact.provenance === "confirmed" && /^building[._]floor_count$/.test(fact.key));
  if (floorCount && /^\d+$/.test(floorCount.value.trim()) && Number(floorCount.value) !== plan.levels.length) {
    return fail("The proposed storey count conflicts with the confirmed count. Update the request and understand the references again.");
  }
  const confirmedHeight = confirmedStoreyHeight(facts);
  const uniformHeights = [...new Set(facts.filter((fact) => fact.provenance === "confirmed" &&
    fact.key === "building.uniform_storey_height" && fact.unit === "m").map(({ value }) => Number(value)))];
  if (uniformHeights.length > 1 || (uniformHeights.length && confirmedHeight !== undefined && Math.abs(confirmedHeight - uniformHeights[0]) > 0.01)) {
    return fail("The confirmed ground floor and uniform storey heights conflict.");
  }
  if (uniformHeights.length && plan.levels.some(({ height }) => Math.abs(height - uniformHeights[0]) > 1e-6)) {
    return fail(`Every storey must use the confirmed ${uniformHeights[0]} m floor-to-floor height.`);
  }
  if (confirmedHeight !== undefined && Math.abs(plan.levels[0].height - confirmedHeight) > 0.01) {
    return fail("The proposed ground-floor height conflicts with the confirmed height. Update the request and understand the references again.");
  }
  let top = 0;
  const levels = plan.levels.map(({ name, height }, index) => {
    const level = { id: `level-${index + 1}`, name, height, base: top };
    top += height;
    return level;
  });
  const walls: Geometry["walls"] = [];
  const openings: Geometry["openings"] = [];
  const slabs: NonNullable<Geometry["slabs"]> = [];
  const entryStairs: NonNullable<Geometry["stairs"]> = [];
  const rings: Point[][] = [];
  for (const [index, storey] of plan.levels.entries()) {
    const level = levels[index];
    const perimeter = storey.perimeter.map((edge, i) => ({
      ...edge, a: edge.at, b: storey.perimeter[(i + 1) % storey.perimeter.length].at,
    }));
    const outward = Math.sign(polygonArea(perimeter.map(({ a }) => a))) || 1;
    const ring: Point[] = [];
    for (const [i, edge] of [...perimeter, ...(storey.partitions ?? [])].entries()) {
      const id = `${level.id}-wall-${i + 1}`;
      const authored = i < perimeter.length ? perimeter[i] : undefined;
      const wall = { id, a: edge.a, b: edge.b, base: level.base, height: level.height,
        thickness: edge.thickness, curveOffset: edge.curveOffset, glazed: edge.glazed, levelId: level.id };
      if (authored) {
        const path = wallPath(wall);
        const segments = path.arc ? Math.max(2, Math.min(Math.floor(128 / perimeter.length), Math.ceil(Math.abs(path.arc.delta) / (Math.PI / 32)))) : 1;
        for (let j = 0; j < segments; j++) ring.push(j === 0 ? wall.a : path.frame(j / segments).point);
      }
      const windowRun = authored?.windowRun;
      if (authored?.openEdge) {
        if (edge.openings?.length || windowRun || edge.glazed) issues.push(`${id} has an open slab edge and cannot also host a wall opening or glazing.`);
        continue;
      }
      const provenance = evidence(id, edge.visibleIn);
      finish(id, edge.finish);
      walls.push({ ...wall, provenance });
      const treatment = developed.get(`${index}-${i}`);
      const authoredOpenings = (edge.openings ?? []).map((cut) => ({ ...cut }));
      if (windowRun) {
        const { count, spacing, offset, width, height, sill, paneGrid, visibleIn } = windowRun;
        const length = wallPath(wall).length;
        const excess = offset + (count - 1) * spacing + width - length;
        // Shift the proposed run as a unit. Clamping just the last bay changes its pitch.
        const shift = plan.referenceIntent === "reconstruction" && excess > 1e-8 && excess <= .010000001 && excess <= offset + 1e-9
          ? Math.min(excess, offset) : 0;
        if (spacing < width || excess - shift > 1e-8) {
          issues.push(`The repeated windows on ${id} do not fit its ${length.toFixed(2)} m length. Adjust the pitch, width, count or starting offset.`);
        } else {
          if (shift) uncertainty.push({ elementId: id, level: "medium", reason: "Shifted the full window run within 10 mm to preserve bay spacing." });
          authoredOpenings.push(...Array.from({ length: count }, (_, j) => ({
            kind: "window" as const, assembly: "glazed" as const, offset: offset - shift + j * spacing, width, height, sill, paneGrid, visibleIn, recess: windowRun.recess,
          })));
        }
      }
      for (const [j, cut] of authoredOpenings.entries()) {
        const openingId = `${id}-opening-${j + 1}`;
        // Preserve width, height and sill. Correct only millimetre-scale overrun in a proposed reference.
        const remaining = wallPath(wall).length - cut.width;
        if (plan.referenceIntent === "reconstruction" && remaining >= 0 && cut.offset > remaining &&
            cut.offset - remaining <= 0.01 && cut.offset - remaining > 1e-8) {
          uncertainty.push({ elementId: openingId, level: "medium", reason: "Aligned opening to the end of its wall within 10 mm." });
          cut.offset = remaining;
        }
        if (treatment) {
          const side = sideOf(edge.a, edge.b, outward > 0);
          const after = side !== "front" ? fromPrecedent[side] : undefined;
          uncertainty.push({ elementId: openingId, level: "high",
            reason: `Developed from the front elevation's bay rhythm (${treatment}${after ? `, as at ${after}` : ""}); a design proposal, not drawn or measured.` });
        }
        openings.push({ id: openingId, wallId: id, kind: cut.kind, width: cut.width, offset: cut.offset,
          height: cut.height, sill: cut.sill, assembly: cut.assembly, recess: cut.recess, swing: cut.kind === "door" ? cut.swing : undefined,
          paneGrid: cut.kind === "window" ? cut.paneGrid ?? undefined : undefined,
          levelId: level.id, provenance: treatment ? "proposed" : evidence(openingId, cut.visibleIn) });
        const entrySteps = "entrySteps" in cut ? (cut as { entrySteps?: { rise: number; run: number } }).entrySteps : undefined;
        if (entrySteps) {
          if (index !== 0 || i >= perimeter.length || cut.kind !== "door") {
            issues.push("Entry steps must connect an exterior ground-floor door to the site.");
            continue;
          }
          const path = wallPath(wall);
          const { point, tangent } = path.frame((cut.offset + cut.width / 2) / path.length);
          const at = (distance: number): Point => [point[0] + outward * tangent.y * distance, point[1] - outward * tangent.x * distance];
          const stairId = `${openingId}-steps`;
          entryStairs.push({ id: stairId, label: "Entrance steps", width: cut.width,
            path: [at(entrySteps.run + edge.thickness / 2), at(edge.thickness / 2)],
            base: -entrySteps.rise, top: 0, toLevelId: level.id, provenance: evidence(stairId, cut.visibleIn) });
        }
      }
    }
    // A storey standing within the one below extends its floor plate over it: the exposed part is a roof terrace,
    // not an open-topped room. A storey that overhangs or sits partly outside keeps its own plate.
    const below = rings.at(-1);
    const terrace = below && within(ring, below);
    rings.push(ring);
    const slabId = `${level.id}-slab`;
    slabs.push({ id: slabId, spaceId: slabId, label: terrace ? `${level.name} floor plate and terrace` : `${level.name} floor plate`,
      outline: terrace ? below : ring, holes: storey.voids,
      base: level.base, thickness: storey.slabThickness, levelId: level.id, provenance: evidence(slabId, storey.visibleIn) });
  }
  // The composed masses on the same storey grid; a void inside the drawn storeys opens their plates and roof.
  const composed = plan.masses?.length ? compileMasses(plan.masses, {
    levels, primary: rings.map((ring) => [[ring]]), slabThickness: plan.levels.map((storey) => storey.slabThickness), finish,
    evidence: (id, sources) => sources?.length ? evidence(id, sources) : "proposed",
  }) : undefined;
  if (composed) {
    issues.push(...composed.issues);
    // Referenced walls and deliberate partitions retain their geometry. Only inferred perimeter is dissolved.
    for (const [i, storey] of plan.levels.entries()) {
      for (const [j, edge] of storey.perimeter.entries()) {
        const id = `${levels[i].id}-wall-${j + 1}`;
        const index = walls.findIndex((wall) => wall.id === id);
        if (index < 0) continue;
        const wall = walls[index];
        const pieces = composed.exterior(i, wall.a, wall.b,
          wall.provenance === "observed" || Boolean(wall.curveOffset) || composed.joinsLowerWing(i, wall.a, wall.b));
        if (pieces.length === 1 && segLength(wall.a, pieces[0][0]) < 1e-6 && segLength(wall.b, pieces[0][1]) < 1e-6) continue;
        const hosted = openings.filter((opening) => opening.wallId === id);
        for (let k = openings.length - 1; k >= 0; k--) if (openings[k].wallId === id) openings.splice(k, 1);
        walls.splice(index, 1, ...pieces.map(([a, b], k) => {
          const wallId = k ? `${id}-part-${k + 1}` : id;
          if (k) finish(wallId, edge.finish);
          const start = segLength(wall.a, a), end = segLength(wall.a, b);
          for (const opening of hosted) {
            if (opening.offset < start - 1e-6 || opening.offset + opening.width > end + 1e-6) continue;
            openings.push({ ...opening, wallId, offset: Math.max(0, opening.offset - start) });
          }
          return { ...wall, id: wallId, a, b };
        }));
      }
    }
    composed.buildWalls();
    walls.push(...composed.walls);
    openings.push(...composed.openings);
  }
  for (const mass of plan.masses ?? []) {
    uncertainty.push({ elementId: `mass:${mass.label}`.slice(0, 60), level: mass.visibleIn?.length ? "medium" : "high",
      reason: `${mass.subtract ? "Void" : "Mass"} composed${mass.rationale ? `: ${mass.rationale}` : ""}`.slice(0, 200) });
  }
  const placed = placeElements(plan, { top, levels, ground: slabs[0].outline, evidence, finish, issues, uncertainty });
  const forms = [...placed.forms, ...(composed?.forms ?? [])];
  const supports: NonNullable<Geometry["columns"]> = [];
  for (const [i, gallery] of (plan.galleries ?? []).entries()) {
    const parts = galleryParts(gallery, i, levels);
    if (!parts.forms) return fail(gallery.name + ": " + parts.error);
    placed.assemblies.push(parts.assembly);
    for (const item of [...parts.forms, ...parts.columns]) item.provenance = evidence(item.id, gallery.visibleIn);
    for (const part of parts.forms) finish(part.id, part.role === "rail" ? gallery.railFinish ?? { material: "metal" } : gallery.finish);
    forms.push(...parts.forms);
    supports.push(...parts.columns);
  }
  const stairs = (plan.stairs ?? []).flatMap((stair, index) => {
    const from = levels[stair.from], to = levels[stair.from + 1];
    if (!from || !to || stair.path.some((point, i) => i > 0 && segLength(point, stair.path[i - 1]) <= 0.01)) {
      issues.push(`Stair ${stair.name} needs a usable path between two adjacent storeys.`);
      return [];
    }
    const arrival = stair.path[stair.path.length - 1];
    const approach = stair.path[stair.path.length - 2];
    const upper = slabs[stair.from + 1];
    const id = `stair-${index + 1}`;
    const candidates = forms.flatMap((form) => {
      if (form.kind !== "extrude" || form.instances?.length || form.clip?.length || form.twist || form.bevel ||
          (form.taper ?? 1) !== 1 || form.thickness || (form.role !== "balcony" && form.role !== "bridge") ||
          (stair.landing && form.label !== stair.landing) || Math.abs(formTop(form) - to.base) > 0.001) return [];
      const end = landingPoint(approach, arrival, stair.width, form.outline, form.holes);
      return end ? [{ id: form.id, end }] : [];
    });
    const onPlate = pointInPolygon(arrival, upper.outline);
    const inVoid = onPlate && upper.holes?.some((hole) => pointInPolygon(arrival, hole) &&
      segmentInsideRing(across(approach, arrival, 0, -stair.width / 2), across(approach, arrival, 0, stair.width / 2), hole, 1e-6));
    const edge = landingPoint(approach, arrival, stair.width, upper.outline, upper.holes);
    const atEdge = edge && (!candidates.length || stair.landing);
    const corrected = stair.landing ? candidates[0]?.end : inVoid ? undefined
      : atEdge ? edge : candidates.length === 1 && !onPlate && !edge ? candidates[0].end : undefined;
    const path = corrected && corrected !== arrival ? [...stair.path.slice(0, -1), corrected] : stair.path;
    if (path !== stair.path) uncertainty.push({ elementId: id, level: "medium",
      reason: `Aligned final flight by ${Math.round(segLength(arrival, corrected!) * 1000)} mm along its axis to the full-width landing.` });
    if (stair.landing && candidates.length !== 1) {
      issues.push(`Stair ${stair.name} must meet the edge of the named balcony or bridge "${stair.landing}" at the upper floor datum.`);
    } else if (!stair.landing && !inVoid && !atEdge) {
      if (candidates.length === 1 && !onPlate && !edge) {
        uncertainty.push({ elementId: id, level: "medium", reason: "Arrival meets the unique deck edge at the upper datum: " + candidates[0].id });
      } else {
        // Only infer an omitted cut for a straight run on a new, unoccupied, uncomposed plate.
        // Explicit void inventories (including []) are design constraints.
        const storey = plan.levels[stair.from + 1];
        const cut = !composed && !storey.voids && !storey.rooms?.length && !storey.partitions?.length &&
          stair.path.length === 2 && !candidates.length && !plan.columns?.length && !forms.length &&
          !plan.levels[stair.from].partitions?.length && !slabs[stair.from].holes?.length &&
          segmentInsideRing(approach, arrival, slabs[stair.from].outline, 1e-7) &&
          flightOpening(approach, arrival, stair.width, to.base - from.base, upper);
        if (cut) {
          upper.holes = [cut];
          uncertainty.push({ elementId: id, level: "medium", reason: "Derived the upper opening from flight width, tread rise and a 2.1 m clearance allowance." });
        } else {
          issues.push(`Stair ${stair.name} at [${arrival.join(", ")}] needs a clear opening inside the upper slab or one matching balcony or bridge edge at ${to.base} m. End the flight on the deck edge. Do not cut an outside void in the main slab.`);
        }
      }
    }
    return [{ id, label: stair.name, path, width: stair.width, base: from.base, top: to.base,
      fromLevelId: from.id, toLevelId: to.id, provenance: evidence(id, stair.visibleIn) }];
  });
  const columns = (plan.columns ?? []).flatMap((column, index) => {
    const level = levels[column.level];
    if (!level) { issues.push(`Column ${index + 1} refers to an unavailable storey.`); return []; }
    const id = `column-${index + 1}`;
    return [{ id, at: column.at, radius: column.radius, levelId: level.id, base: level.base,
      height: level.height, provenance: evidence(id, column.visibleIn) }];
  });
  const pergolas = (plan.pergolas ?? []).flatMap((pergola, index) => {
    const level = levels[pergola.level];
    if (!level || !pergola.path.some((point, i) => i > 0 && segLength(point, pergola.path[i - 1]) > 0.01)) {
      issues.push(`Pergola ${pergola.name} needs a usable path and storey.`);
      return [];
    }
    const id = `pergola-${index + 1}`;
    return [{ id, label: pergola.name, path: pergola.path, width: pergola.width, height: pergola.height,
      base: level.base, levelId: level.id, provenance: evidence(id, pergola.visibleIn) }];
  });
  if (plan.roof.kind !== "none" && forms.some((form) => form.role === "roof")) {
    issues.push("Choose one main roof system. Use the parametric roof or the standard roof.");
  }
  const roofEvidence = plan.roof.kind === "none" ? undefined : evidence("roof", plan.roof.visibleIn);
  const roofOutline = rings.at(-1)!;
  const roofVoids = plan.roof.voids;
  if (roofVoids?.length && (plan.roof.kind !== "flat" || roofVoids.some((hole) =>
    Math.abs(polygonArea(hole)) < 0.01 || isSelfIntersecting(hole) ||
    hole.some((point) => !pointInPolygon(point, roofOutline)) || roomOverlap(hole, roofOutline) < Math.abs(polygonArea(hole)) - 1e-6))) {
    issues.push("Roof voids need separate, simple rings wholly inside a flat roof outline.");
  }
  if (issues.length) return fail(...[...new Set(issues.splice(0))]);
  const flatPlate = composed && plan.roof.kind === "flat" && {
    id: "roof", spaceId: "roof", label: "Main roof", outline: roofOutline, holes: roofVoids, role: "roof" as const,
    base: top, thickness: plan.levels.at(-1)!.slabThickness, provenance: roofEvidence!,
  };
  const finalSlabs = composed ? composed.plates(slabs, flatPlate || undefined) : slabs;
  if (composed?.issues.length) return fail(...composed.issues);
  const rooms: NonNullable<Geometry["rooms"]> = [];
  for (const [index, storey] of plan.levels.entries()) {
    const levelId = levels[index].id;
    for (const { spaceId, label, outline } of storey.rooms ?? []) {
      const boundary = roomBoundary({ units: "m", walls, slabs: finalSlabs }, levelId, outline);
      if (!boundary) return fail(`${label} requires a floor plate and a continuous wall boundary on ${levelId}.`);
      if (rooms.some((room) => room.programSpaceId === spaceId ||
        (room.levelId === levelId && roomOverlap(room.outline!, outline) > 0.01))) {
        return fail(`${label} duplicates a space id or overlaps another room on ${levelId}.`);
      }
      rooms.push({ id: `room-${rooms.length + 1}`, programSpaceId: spaceId, label, levelId, outline,
        slabId: boundary.slabId, wallIds: boundary.wallIds, provenance: "proposed" });
    }
  }
  const siteAreas: NonNullable<Geometry["slabs"]> = [];
  for (const { spaceId, label, outline, level: index = 0, finish } of plan.siteAreas ?? []) {
    const level = levels[index];
    if (!level) return fail(`${label} refers to an unavailable storey.`);
    const area = Math.abs(polygonArea(outline));
    const openAir = index === 0 ? siteAreaFits({ units: "m", slabs: [...finalSlabs, ...siteAreas] }, spaceId, outline)
      : !isSelfIntersecting(outline) && area > 0.01 && roomOverlap(outline, rings[index]) <= 0.01 &&
        !composed?.footprints.some((footprint) => !footprint.void && footprint.base === level.base &&
          roomOverlap(outline, footprint.outline, footprint.holes) > 0.01) &&
        finalSlabs.some((slab) => slab.levelId === level.id && !slab.role && roomOverlap(outline, slab.outline, slab.holes) >= area - 0.01);
    if (!openAir || rooms.some((room) => room.programSpaceId === spaceId) || siteAreas.some((site) =>
      site.spaceId === spaceId || (site.levelId === level.id && roomOverlap(outline, site.outline) > 0.01))) {
      return fail(`${label} needs a distinct open-air boundary ${index === 0 ? "outside occupied ground-floor areas" : "on an exposed portion of the storey's slab"}.`);
    }
    const id = `site-area-${siteAreas.length + 1}`;
    siteAreas.push({ id, spaceId, label, outline, role: "site", levelId: level.id, base: level.base, thickness: 0.08, provenance: "proposed" });
    if (finish) elementMaterials.push({ elementId: id, material: finish.material, color: finish.color ?? materialColour(finish.material) });
  }
  const facades = plan.references.flatMap((reference) => reference.role === "geometry" && reference.side ? [{
    side: reference.side, description: reference.note, source: reference.source, provenance: "observed" as const,
  }] : []);
  const parsed = Geometry.safeParse({
    units: "m", floor: slabs[0].outline, walls, openings, furniture: [], levels, slabs: [...finalSlabs, ...siteAreas], stairs: [...stairs, ...entryStairs], columns: [...columns, ...supports], pergolas, forms, facades, elementMaterials,
    ...(rooms.length ? { rooms } : {}),
    ...(placed.assemblies.length ? { assemblies: placed.assemblies } : {}),
    ...(plan.strategy || plan.design ? { design: {
      typology: plan.strategy?.typology ?? "building", composition: plan.strategy?.composition ?? "freeform", primary: plan.strategy?.primary,
      ...(plan.design ? { styles: plan.design.styles, principles: plan.design.principles, intent: plan.design.intent, ...(plan.design.sides || Object.keys(fromPrecedent).length ? { sides: { ...fromPrecedentSides(developed, plan), ...plan.design.sides } } : {}),
        ...(precedents.length ? { precedents: precedents.map(({ precedent }) => ({ id: precedent.id, name: precedent.name, wikidata: precedent.wikidata })) } : {}) } : {}),
    } } : {}),
    // A source-free, unstyled design gets restrained functional edges. Measured work and named styles keep their own grammar.
    // The façade grammar follows the styles; a cornice the plan already places as a moulding is not doubled.
    ...(plan.design?.styles.length || plan.design?.facade || (sourceCount === 0 && Boolean(plan.strategy?.typology || plan.design?.intent)) ? { facade: {
      ...(sourceCount === 0 && !plan.design?.styles.length ? FUNCTIONAL_FACADE : {}),
      ...(forms.some((form) => form.kind === "component" && form.component.type === "moulding") ? { cornice: "none" as const } : {}),
      ...plan.design?.facade, provenance: plan.design?.facade ? "inferred" as const : "proposed" as const,
    } } : {}),
    ceiling: false, materials: { ...plan.materials, roof: plan.roof.finish?.color ?? plan.materials.roof },
    ...(plan.surfaceMaterials ? { surfaceMaterials: { ...plan.surfaceMaterials,
      ...(plan.roof.finish ? { roof: plan.roof.finish.material } : {}),
    } } : {}),
    ...(plan.sceneSettings ? { sceneSettings: plan.sceneSettings } : {}),
    roof: { kind: plan.roof.kind, pitchDeg: plan.roof.pitchDeg, slopeAxis: plan.roof.slopeAxis, outline: roofOutline, holes: roofVoids,
      material: plan.roof.finish?.material, drainage: plan.roof.drainage, provenance: roofEvidence },
    ...(composed ? { footprints: composed.footprints } : {}),
    basis: { kind: "proportional", note: uniformHeights.length
      ? `Floor-to-floor heights use the confirmed ${uniformHeights[0]} m datum. Other dimensions and unseen geometry are estimates.`
      : "Concept model. Visible features are linked to references; unmeasured positions, dimensions and unseen geometry are estimates." },
    ...(plan.programs ? { programs: plan.programs } : {}),
    sourceLinks: links, uncertainty,
  });
  if (!parsed.success) return fail(...parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`));
  const facadeModel = developUnreferencedFacades(parsed.data, plan, sourceCount);
  const addedInteriors = composeInteriors(facadeModel, program);
  const model = addedInteriors.length ? { ...facadeModel, forms: [...forms, ...addedInteriors] } : facadeModel;
  const checked = validateGeometry(model);
  if (!checked.ok) return fail(...checked.errors.map(({ path, message }) => `${path}: ${message}`));
  const geometry = refineFacade(model, plan.design?.facade ?? {});
  const editableMasses = compiledMassRecipes(geometry, plan);
  return { geometry: editableMasses.length ? { ...geometry, editableMasses } : geometry, issues: checked.warnings.map(({ message }) => message) };
}

/** Only isolated, proposed solids with source recipes have a safe independent rebuild boundary. */
export function compiledMassRecipes(model: Geometry, plan: ConstructionPlan): NonNullable<Geometry["editableMasses"]> {
  if (model.units !== "m" || !model.footprints?.length) return [];
  const footprint = model.footprints;
  return (plan.masses ?? []).flatMap((mass, index) => {
    if (!mass.detached || mass.from !== 0 || mass.subtract || mass.visibleIn?.length || mass.on || mass.assembly) return [];
    const id = compiledMassId(index, mass.label);
    const owns = (key: string) => key.startsWith(`${id}-`);
    const plates = footprint.filter(({ id }) => owns(id));
    if (!plates.length || plates.some((plate) => footprint.some((other) => !owns(other.id) &&
      Math.abs(other.base - plate.base) < 0.001 && touches(plate.outline, [other.outline, ...(other.holes ?? [])])))) return [];
    const ids = [...model.walls, ...model.openings, ...(model.slabs ?? []), ...(model.forms ?? []), ...plates].filter(({ id }) => owns(id)).map(({ id }) => id);
    const candidate = EditableMass.safeParse({ id, units: model.units, memberIds: ids, fingerprint: massFingerprint(model, new Set(ids)),
      recipe: { ...mass, fromLevelId: model.levels?.[mass.from]?.id, toLevelId: model.levels?.[mass.to]?.id,
        material: mass.finish?.material, materialColor: mass.finish?.color, slabThicknesses: plan.levels.map(({ slabThickness }) => slabThickness) } });
    return candidate.success ? [candidate.data] : [];
  });
}

/** Add removable, style-neutral façade development only to inferred exterior faces outside the references. */
function developUnreferencedFacades(model: Geometry, plan: ConstructionPlan, sourceCount: number): Geometry {
  if (!sourceCount || plan.design?.styles.length || plan.design?.facade || !(plan.strategy?.typology || plan.design?.intent)) return model;

  const referencedSides = new Set(plan.references
    .filter((reference) => reference.role === "geometry" && reference.side)
    .map((reference) => reference.side!));
  const sideByWall = new Map<string, ReturnType<typeof perimeterEdges>[number]["side"]>();
  plan.levels.forEach((level, levelIndex) => perimeterEdges(level).forEach(({ side }, edgeIndex) => {
    sideByWall.set(`level-${levelIndex + 1}-wall-${edgeIndex + 1}`, side);
  }));

  let changed = false;
  const walls = model.walls.map((wall) => {
    const side = sideByWall.get(wall.id);
    if (wall.provenance !== "inferred" || wall.facade || wall.glazed || !side || referencedSides.has(side) || !exteriorSide(wall, model)) return wall;
    changed = true;
    return { ...wall, facade: { ...FUNCTIONAL_FACADE, provenance: "proposed" as const } };
  });
  return changed ? { ...model, walls } : model;
}

/**
 * Inspection and refinement, once: the façade critic's bounded fixes are applied to a façade Studio proposed or
 * inferred, never to a choice the plan states explicitly, never to a confirmed façade, and never to walls,
 * openings or forms. A single pass, not a loop; what it cannot fix stays in the design check for the student.
 */
function refineFacade(model: Geometry, explicit: Record<string, unknown>): Geometry {
  if (!model.facade || model.facade.provenance === "confirmed") return model;
  const changes: Record<string, unknown> = {};
  for (const finding of critiqueFacade(model, model.levels ?? [])) for (const op of finding.fix ?? []) {
    if (op.facadeField in explicit || (op.facadeField === "cornice" && model.facade.cornice === "none")) continue;
    changes[op.facadeField] = op.option ?? op.value ?? op.flag;
  }
  if (!Object.keys(changes).length) return model;
  const facade = FacadeSpec.safeParse({ ...model.facade, ...changes, provenance: undefined });
  return facade.success ? { ...model, facade: { ...facade.data, provenance: model.facade.provenance } } : model;
}

/** The treatment each side was developed with, read from the developed walls. */
function fromPrecedentSides(developed: Map<string, string>, plan: ConstructionPlan) {
  const out: Partial<Record<"left" | "right" | "rear", string>> = {};
  for (const [key, treatment] of developed) {
    const [level, edge] = key.split("-").map(Number);
    const side = perimeterEdges(plan.levels[level])[edge]?.side;
    if (side && side !== "front") out[side] ??= treatment;
  }
  return out;
}

/** Register supplementary forms and masses without changing the reviewed plan's native elements. */
export function attachConstructionForms(building: BuildingResult, plan: ConstructionPlan, sourceCount: number): Result {
  const { geometry: base, projectPlanPoint } = building;
  const registration = plan.planRegistration;
  if (!base || !projectPlanPoint || !registration) {
    return { geometry: null, issues: ["Supplementary geometry needs at least three matching plan landmarks."] };
  }
  const from = registration.anchors.map(({ model }) => model);
  const to = registration.anchors.flatMap(({ image }) => {
    const point = projectPlanPoint(registration.source, image);
    return point ? [point] : [];
  });
  const geometricSource = plan.references.some(({ source, role }) => source === registration.source && role === "geometry");
  const landmarks = [...base.walls.flatMap(({ a, b }) => [a, b]), ...(base.columns ?? []).map(({ at }) => at)];
  const anchorSpan = Math.max(0, ...to.flatMap((point) => to.map((other) => segLength(point, other))));
  const supported = to.every((point) => landmarks.some((anchor) => segLength(point, anchor) <= Math.max(0.12, anchorSpan * 0.025)));
  const transform = geometricSource && supported && to.length === from.length ? registerPlan(from, to) : null;
  if (!transform) return { geometry: null, issues: ["The supplementary landmarks do not align with the reviewed plan."] };
  const origin = transform([0, 0]), x = transform([1, 0]);
  const scale = segLength(origin, x);
  const transformVector = (vector: Point): Point => {
    const [tx, ty] = transform(vector);
    return [tx - origin[0], ty - origin[1]];
  };
  if (scale < 0.1 || scale > 10) return { geometry: null, issues: ["The supplementary scale is inconsistent with the reviewed plan."] };
  const result = compileConstruction({ ...plan, masses: undefined }, sourceCount);
  if (!result.geometry) return result;
  const levels = base.levels ?? [];
  if (levels.length !== plan.levels.length) return { geometry: null, issues: ["The references disagree on the number of storeys."] };
  const top = Math.max(...levels.map(({ base, height }) => base + height));
  const forms: Form[] = [];
  const idMap = new Map<string, string>();
  const planLevels = result.geometry.levels ?? [];
  const programLevels = new Map(expandAssemblyPrograms(plan).forms.map(({ id, level }) => [id, level]));
  const planTop = Math.max(...planLevels.map(({ base, height }) => base + height));
  const turn = Math.atan2(x[1] - origin[1], x[0] - origin[0]) * 180 / Math.PI;
  const registeredMaterials: NonNullable<Geometry["elementMaterials"]> = [];
  const registeredLinks: NonNullable<Geometry["sourceLinks"]> = [];
  const issueList: string[] = [];
  const reviewedSlabs = base.slabs ?? [];
  const massSlabs = reviewedSlabs.length ? reviewedSlabs : [{
    id: "reviewed-floor", spaceId: "reviewed-floor", label: "Reviewed floor", outline: base.floor,
    base: levels[0].base, levelId: levels[0].id, thickness: 0.15, provenance: "observed" as const,
  }];
  const composed = plan.masses?.length ? compileMasses(plan.masses.map((mass) => ({
    ...mass, outline: mass.outline.map(transform),
    plateStep: mass.plateStep && {
      ...mass.plateStep, pivot: transform(mass.plateStep.pivot),
      shift: mass.plateStep.shift && transformVector(mass.plateStep.shift),
    },
    setback: mass.setback === undefined ? undefined : mass.setback * scale,
    rise: mass.rise === undefined ? undefined : mass.rise * scale,
    thickness: mass.thickness === undefined ? undefined : mass.thickness * scale,
    bay: mass.bay === undefined ? undefined : mass.bay * scale,
    window: mass.window && { width: mass.window.width * scale, height: mass.window.height * scale, sill: mass.window.sill * scale },
  })), {
    levels, preservePrimary: true,
    primary: levels.map(({ base: datum }) => {
      const plates = massSlabs.filter((slab) => !slab.role && Math.abs(slab.base - datum) < 1e-6);
      return polygon.union(plates.map((slab) => [slab.outline, ...(slab.holes ?? [])]))
        .map((part) => part.map((ring) => ring.slice(0, -1)));
    }),
    slabThickness: levels.map(({ id }) => massSlabs.find((slab) => slab.levelId === id)?.thickness ?? 0.25),
    evidence(id, sources = []) {
      const unique = [...new Set(sources)];
      for (const source of unique) {
        if (!plan.references.some((ref) => ref.source === source && ref.role !== "appearance")) {
          issueList.push(`${id} claims geometry from unavailable or appearance-only reference ${source + 1}.`);
        } else {
          registeredLinks.push({ elementId: id, source, note: "Registered to the reviewed plan; dimensions are estimated." });
        }
      }
      return unique.length ? "observed" : "proposed";
    },
    finish(id, value) {
      if (value) registeredMaterials.push({ elementId: id, material: value.material, color: value.color ?? materialColour(value.material) });
    },
  }) : undefined;
  if (composed) {
    for (const [index, level] of levels.entries()) for (const wall of base.walls) {
      if (wall.levelId ? wall.levelId !== level.id : Math.abs((wall.base ?? 0) - level.base) > 1e-6) continue;
      const points = wallPath(wall).points();
      points.slice(1).forEach((point, i) => composed.exterior(index, points[i], point, true));
    }
    composed.buildWalls();
  }
  const slabs = composed?.plates(massSlabs) ?? base.slabs;
  if (composed?.issues.length || issueList.length) return { geometry: null, issues: [...(composed?.issues ?? []), ...issueList] };
  for (const form of result.geometry.forms ?? []) {
    // Keep each element's height above its own datum (a storey or the top), scaled to the reviewed plan.
    const levelIndex = programLevels.get(form.id) ?? (form.levelId ? planLevels.findIndex(({ id }) => id === form.levelId) : -1);
    const planDatum = levelIndex >= 0 ? planLevels[levelIndex].base : planTop;
    const datum = levelIndex >= 0 ? levels[levelIndex].base : top;
    const common = { id: `detail-${form.id}`, base: datum + (form.base - planDatum) * scale,
      levelId: form.levelId && levelIndex >= 0 ? levels[levelIndex].id : undefined,
      ...(form.restsOn ? { restsOn: `detail-${form.restsOn}` } : {}),
      ...(form.assemblyId ? { assemblyId: `detail-${form.assemblyId}` } : {}) };
    idMap.set(form.id, common.id);
    const scaled = (number?: number) => number === undefined ? undefined : number * scale;
    const inst = form.instances ? {
      instances: form.instances.map((entry) => {
        const mapped = transform([entry.at[0], entry.at[1]]);
        return { ...entry, at: [mapped[0], mapped[1], entry.at[2] * scale] as [number, number, number],
          ...(entry.rotation !== undefined ? { rotation: entry.rotation + turn } : {}),
          ...(entry.scale !== undefined ? { scale: entry.scale * scale } : {}) };
      }),
    } : {};
    const clip = form.clip ? {
      clip: form.clip.map(({ normal, offset }) => ({ normal, offset: offset * scale })),
    } : {};
    if (form.kind === "sweep") {
      forms.push({ ...form, ...common, ...inst, ...clip, spine: { ...form.spine, points: form.spine.points.map(transform) } as typeof form.spine,
        width: form.width * scale, height: form.height * scale,
        endWidth: scaled(form.endWidth), endHeight: scaled(form.endHeight), repeat: scaled(form.repeat),
        ...(form.elevations ? { elevations: form.elevations.map((z) => z * scale) } : {}) });
    } else if (form.kind === "loft") {
      forms.push({ ...form, ...common, ...inst, ...clip, ...(form.thickness !== undefined ? { thickness: form.thickness * scale } : {}),
        profiles: form.profiles.map((profile) => ({
          ...profile, elevation: profile.elevation * scale, outline: profile.outline.map(transform),
        })) });
    } else if (form.kind === "extrude") {
      forms.push({ ...form, ...common, ...inst, ...clip, outline: form.outline.map(transform), height: form.height * scale,
        ...(form.holes ? { holes: form.holes.map((hole) => hole.map(transform)) } : {}),
        ...(form.thickness !== undefined ? { thickness: form.thickness * scale } : {}),
        ...(form.bevel !== undefined ? { bevel: form.bevel * scale } : {}) });
    } else if (form.kind === "mesh") {
      forms.push({ ...form, ...common, ...inst, ...clip, vertices: form.vertices.map(([vx, vy, vz]) => {
        const mapped = transform([vx, vy]);
        return [mapped[0], mapped[1], vz * scale] as [number, number, number];
      }) });
    } else if (form.kind === "component") {
      forms.push({ ...form, ...common, center: transform(form.center), rotation: ((form.rotation + turn) % 360 + 360) % 360,
        component: scaleComponent(form.component, scale) });
    } else if (form.angle === 360 || (x[0] > origin[0] && Math.abs(x[1] - origin[1]) < 1e-6)) {
      forms.push({ ...form, ...common, ...inst, ...clip, ...(form.thickness !== undefined ? { thickness: form.thickness * scale } : {}),
        center: transform(form.center), profile: form.profile.map(([r, elevation]) => [r * scale, elevation * scale]) });
    } else {
      return { geometry: null, issues: ["This partial revolution needs its opening aligned to the reviewed plan."] };
    }
  }
  const assemblies = (result.geometry.assemblies ?? []).map((item) => ({ ...item, id: `detail-${item.id}`,
    ...(item.parentId ? { parentId: `detail-${item.parentId}` } : {}) }));
  const rekey = <T extends { elementId: string }>(items: T[] = []) => items.flatMap((item) => {
    const id = idMap.get(item.elementId);
    return id ? [{ ...item, elementId: id }] : [];
  });
  if (forms.some((form) => form.role === "roof") && base.roof.kind !== "none") {
    return { geometry: null, issues: ["The reviewed model has a roof. Replace it through an explicit model edit."] };
  }
  const parsed = Geometry.safeParse({ ...base,
    walls: [...base.walls, ...(composed?.walls ?? [])], openings: [...base.openings, ...(composed?.openings ?? [])],
    slabs, forms: [...(base.forms ?? []), ...forms, ...(composed?.forms ?? [])],
    ...(composed ? { footprints: composed.footprints } : {}),
    ...(assemblies.length ? { assemblies: [...(base.assemblies ?? []), ...assemblies] } : {}),
    sourceLinks: [...(base.sourceLinks ?? []), ...rekey(result.geometry.sourceLinks), ...registeredLinks],
    uncertainty: [...(base.uncertainty ?? []), ...rekey(result.geometry.uncertainty)],
    elementMaterials: [...(base.elementMaterials ?? []), ...rekey(result.geometry.elementMaterials), ...registeredMaterials],
  });
  if (!parsed.success) return { geometry: null, issues: ["The supplementary geometry exceeds the model limits."] };
  const checked = validateGeometry(parsed.data);
  return checked.ok ? { geometry: parsed.data, issues: [] }
    : { geometry: null, issues: checked.errors.map(({ message }) => message) };
}

// ------------------------------------------------------------------ hierarchical placement

type Placement = {
  top: number;
  levels: { id: string; base: number }[];
  ground: Point[];
  evidence(id: string, sources?: number[]): "observed" | "inferred" | "proposed";
  finish(id: string, value?: { material: string; color?: string }): void;
  issues: string[];
  uncertainty: NonNullable<Geometry["uncertainty"]>;
};

function centroid(points: Point[]): Point {
  let area = 0, x = 0, y = 0;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    const cross = ax * by - bx * ay;
    area += cross; x += (ax + bx) * cross; y += (ay + by) * cross;
  });
  if (Math.abs(area) < 1e-9) return [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
  return [x / (3 * area), y / (3 * area)];
}

/** Whether a storey outline lies within the one below; corners on its edge count, nudged 1 cm inward. */
function within(ring: Point[], below: Point[]): boolean {
  const [cx, cy] = centroid(ring);
  return ring.every(([x, y]) => {
    const d = Math.hypot(cx - x, cy - y) || 1;
    return pointInPolygon([x + (cx - x) * 0.01 / d, y + (cy - y) * 0.01 / d], below);
  });
}

/**
 * Builds the assembly hierarchy and places every form and component in dependency order: an element that
 * stands `on` another is seated on that element's top, and symmetric repetition makes derived instances.
 */
function placeElements(plan: ConstructionPlan, context: Placement) {
  const { issues } = context;
  const assemblies: NonNullable<Geometry["assemblies"]> = [];
  const assemblyIds = new Map<string, string>();
  const strategy = plan.strategy;
  if (strategy) {
    for (const item of strategy.assemblies) {
      if (assemblyIds.has(item.name)) issues.push(`Assembly ${item.name} is named twice.`);
      else assemblyIds.set(item.name, `assembly-${assemblyIds.size + 1}`);
    }
    for (const item of strategy.assemblies) {
      const id = assemblyIds.get(item.name)!;
      if (assemblies.some((existing) => existing.id === id)) continue;
      if (item.parent && !assemblyIds.has(item.parent)) issues.push(`Assembly ${item.name} is part of an unknown assembly ${item.parent}.`);
      const parentId = item.parent ? assemblyIds.get(item.parent) : undefined;
      assemblies.push({ id, label: item.name, role: item.role, ...(parentId ? { parentId } : {}) });
    }
    for (const item of assemblies) {
      const seen = new Set([item.id]);
      for (let parent = item.parentId; parent; parent = assemblies.find((other) => other.id === parent)?.parentId) {
        if (seen.has(parent)) { issues.push(`The assembly hierarchy loops through ${item.label}.`); break; }
        seen.add(parent);
      }
    }
    if (!assemblyIds.has(strategy.primary)) issues.push(`The primary assembly ${strategy.primary} is not in the hierarchy.`);
  }
  const expanded = expandAssemblyPrograms(plan);
  issues.push(...expanded.issues);
  for (const { id, label, parentId, parentName, role } of expanded.assemblies) {
    const parent = parentId ?? (parentName ? assemblyIds.get(parentName) : undefined);
    if (parentName && !parent) issues.push(`${label} names an unknown parent assembly, ${parentName}.`);
    assemblies.push({ id, label, role, ...(parent ? { parentId: parent } : {}) });
    assemblyIds.set(id, id);
  }
  const assemblyOf = (label: string, name?: string) => {
    if (!name) return undefined;
    const id = assemblyIds.get(name);
    if (!id) issues.push(`${label} names an assembly, ${name}, that the strategy does not define.`);
    return id;
  };

  type Item = { label: string; on?: string; kind: "form" | "component"; index: number };
  const instructions = [...(plan.forms ?? []).map((form, index) => ({ ...form, id: `form-${index + 1}`, displayLabel: form.label })), ...expanded.forms];
  const allComponents = [
    ...(plan.components ?? []).map((component, index) => ({ ...component, id: `component-${index + 1}`, displayLabel: component.label, index })),
    ...expanded.components.map((component, index) => ({ ...component, index: (plan.components?.length ?? 0) + index })),
  ];
  const items: Item[] = [
    ...instructions.map((form, index): Item => ({ label: form.label, on: form.on, kind: "form", index })),
    ...allComponents.map((component, index): Item => ({ label: component.label, on: component.on, kind: "component", index })),
  ];
  const byLabel = new Map<string, Item>();
  const duplicated = new Set<string>();
  for (const item of items) {
    if (byLabel.has(item.label)) duplicated.add(item.label);
    else byLabel.set(item.label, item);
  }
  // Dependency order: supports before what stands on them. A loop is refused.
  const order: Item[] = [];
  const state = new Map<Item, "visiting" | "done">();
  const visit = (item: Item) => {
    if (state.get(item) === "done") return;
    if (state.get(item) === "visiting") { issues.push(`${item.label} stands on itself through other elements.`); return; }
    state.set(item, "visiting");
    if (item.on) {
      const support = byLabel.get(item.on);
      if (!support) issues.push(`${item.label} stands on ${item.on}, which the plan does not contain.`);
      else if (duplicated.has(item.on)) issues.push(`${item.label} stands on ${item.on}, but more than one element has that label.`);
      else visit(support);
    }
    state.set(item, "done");
    order.push(item);
  };
  items.forEach(visit);

  const instances = new Map<string, Form[]>();
  const about = centroid(context.ground);
  const datumFor = (item: Item, level: number | undefined, offset: number | undefined, copy = 0, copies = 1) => {
    if (item.on) {
      const support = instances.get(item.on) ?? [];
      const seat = support.length === copies ? support[copy] : support[0];
      if (!seat) return undefined;
      return { base: formTop(seat) + (offset ?? 0), restsOn: seat.id };
    }
    const datum = level === undefined ? context.top : context.levels[level]?.base;
    return datum === undefined ? undefined : { base: datum + (offset ?? 0) };
  };

  const forms: Form[] = [];
  for (const item of order) {
    if (item.kind === "form") {
      const form = instructions[item.index];
      const { id } = form;
      const datum = datumFor(item, form.level, form.offset);
      if (!datum) { issues.push(`${form.displayLabel} refers to an unavailable storey or support.`); continue; }
      let extrudeFields: Record<string, unknown> = {};
      if (form.kind === "extrude" && form.outline) {
        const ccw = polygonArea(form.outline) < 0 ? [...form.outline].reverse() : form.outline;
        const shifted = form.offsetBy ? offsetPolygon(ccw, form.offsetBy) : ccw;
        let outline = shifted;
        let holes = form.holes ?? [];
        if (form.subtractOutlines?.length) {
          const diff = polygon.difference([shifted, ...holes], ...form.subtractOutlines.map((ring) => [polygonArea(ring) < 0 ? [...ring].reverse() : ring]));
          if (!diff.length) { issues.push(`${form.displayLabel}: boolean subtraction removed the entire profile.`); continue; }
          if (diff.length !== 1) { issues.push(`${form.displayLabel}: subtraction splits the outline. Model the separate parts as individual extrusions.`); continue; }
          const [outer, ...inner] = diff[0];
          outline = outer.slice(0, -1);
          holes = inner.map((ring) => ring.slice(0, -1));
        }
        extrudeFields = { outline, ...(holes.length ? { holes } : {}) };
      }
      const loft = form.kind === "loft" ? resolveLoftProfiles(form) : undefined;
      if (loft?.error) { issues.push(`${form.displayLabel}: ${loft.error}`); continue; }
      const parsed = Form.safeParse({
        ...form, ...extrudeFields, ...(loft ? { profiles: loft.profiles } : {}),
        label: form.displayLabel, base: datum.base, provenance: context.evidence(id, form.visibleIn),
        ...(form.level !== undefined && context.levels[form.level] && Math.abs(datum.base - context.levels[form.level].base) < 1e-6
          ? { levelId: context.levels[form.level].id } : {}),
        ...(datum.restsOn ? { restsOn: datum.restsOn } : {}),
        ...(form.assembly ? { assemblyId: assemblyOf(form.label, form.assembly) } : {}),
        ...(form.kind === "sweep" ? { spine: { curve: form.curve, points: form.points } } : {}),
      });
      if (!parsed.success) { issues.push(`${form.displayLabel}: ${parsed.error.issues[0].message}`); continue; }
      context.finish(id, form.finish);
      instances.set(form.label, [parsed.data]);
      forms.push(parsed.data);
      continue;
    }
    const component = allComponents[item.index] as (typeof allComponents)[number] & { mirror?: "none" | "x" | "y" | "xy"; radial?: number; about?: Point; finish?: { material: string; color?: string } };
    const spec = componentFromWire(component as Parameters<typeof componentFromWire>[0]);
    if (!spec.ok) { issues.push(`${component.label}: ${spec.message}`); continue; }
    const centre = component.about ?? about;
    const rotation = component.rotation ?? 0;
    const seatingSweep = spec.spec.type === "seating" ? spec.spec.sweep : undefined;
    if (seatingSweep !== undefined && component.radial && seatingSweep > 360 / component.radial) {
      issues.push(`${component.label}: the seating blocks overlap. Reduce the sweep or the radial count.`);
      continue;
    }
    let places: { at: Point; rotation: number }[] = [{ at: component.at, rotation }];
    // Facing (sin r, -cos r) in plan: a reflection across x turns r into -r, across y into 180 - r.
    const mirror = component.mirror ?? "none";
    if (mirror === "x" || mirror === "xy") places = [...places, ...places.map(({ at, rotation }) => ({ at: [2 * centre[0] - at[0], at[1]] as Point, rotation: -rotation }))];
    if (mirror === "y" || mirror === "xy") places = [...places, ...places.map(({ at, rotation }) => ({ at: [at[0], 2 * centre[1] - at[1]] as Point, rotation: 180 - rotation }))];
    if (component.radial) {
      const turns = component.radial;
      places = places.flatMap((place) => Array.from({ length: turns }, (_, k) => {
        const angle = 2 * Math.PI * k / turns, dx = place.at[0] - centre[0], dy = place.at[1] - centre[1];
        return { at: [centre[0] + dx * Math.cos(angle) - dy * Math.sin(angle), centre[1] + dx * Math.sin(angle) + dy * Math.cos(angle)] as Point,
          rotation: place.rotation + 360 * k / turns };
      }));
    }
    places = places.filter((place, i) => places.findIndex((other) => segLength(other.at, place.at) < 1e-6
      && (seatingSweep === undefined || Math.abs(Math.sin((other.rotation - place.rotation) * Math.PI / 360)) < 1e-6)) === i).slice(0, 32);
    const level = component.level !== undefined ? context.levels[component.level] : undefined;
    const assemblyId = assemblyOf(component.label, component.assembly);
    const placedInstances: Form[] = [];
    for (const [copy, place] of places.entries()) {
      const id = copy ? `${component.id}-${copy + 1}` : component.id;
      const datum = datumFor(item, component.level, component.offset, copy, places.length);
      if (!datum) { issues.push(`${component.label} refers to an unavailable storey or support.`); break; }
      const first = placedInstances[0];
      const provenance = copy === 0 ? context.evidence(id, component.visibleIn)
        : first.provenance === "observed" ? "derived" as const : first.provenance;
      if (copy) context.uncertainty.push({ elementId: id, level: "medium", reason: `Repeated from ${component.label} by the composition's symmetry.` });
      const parsed = Form.safeParse({
        id, label: copy ? `${component.displayLabel} ${copy + 1}` : component.displayLabel, role: COMPONENT_ROLE[spec.spec.type],
        kind: "component", base: datum.base, center: place.at, rotation: ((place.rotation % 360) + 360) % 360,
        component: spec.spec, provenance, ...(datum.restsOn ? { restsOn: datum.restsOn } : {}),
        ...(level && !component.offset && !component.on ? { levelId: level.id } : {}),
        ...(assemblyId ? { assemblyId } : {}),
      });
      if (!parsed.success) { issues.push(`${component.label}: ${parsed.error.issues[0].message}`); break; }
      context.finish(id, component.finish);
      placedInstances.push(parsed.data);
    }
    instances.set(component.label, placedInstances);
    forms.push(...placedInstances);
  }
  return { forms, assemblies };
}

/** Expands reusable `programs` definitions into validated `Form[]`, `assemblies`, and `elementMaterials` against an existing storey grid. */
export function compileProgramsToForms(
  programs: NonNullable<ConstructionPlan["programs"]>,
  levels: { id: string; base: number }[],
  top: number,
  provenance: "proposed" | "confirmed" = "confirmed",
) {
  const issues: string[] = [];
  const elementMaterials: NonNullable<Geometry["elementMaterials"]> = [];
  const finish = (elementId: string, value?: { material: string; color?: string }) => {
    if (!value) return;
    const mat = (MATERIAL_NAMES as readonly string[]).includes(value.material) ? value.material as MaterialName : "plaster";
    elementMaterials.push({ elementId, material: mat, color: value.color ?? materialColour(mat) });
  };
  const dummyLevels = (levels.length ? levels : [{ id: "level-1", base: 0 }]).map((level, i) => ({
    name: `Level ${i + 1}`,
    height: 3.2,
    perimeter: [{ at: [0, 0] as Point, thickness: 0.2 }, { at: [10, 0] as Point, thickness: 0.2 }, { at: [10, 10] as Point, thickness: 0.2 }],
    slabThickness: 0.2,
  }));
  const stubPlan: ConstructionPlan = {
    title: "Programs",
    references: [],
    levels: dummyLevels,
    roof: { kind: "none", pitchDeg: 0 },
    materials: { floor: "#d9d4cc", walls: "#e6e1d6", ceiling: "#f4f1ea", roof: "#555b61" },
    assumptions: [],
    programs,
  };
  const result = placeElements(stubPlan, {
    top,
    levels,
    ground: [[0, 0], [10, 0], [10, 10], [0, 10]],
    evidence: () => provenance === "confirmed" ? "inferred" : "proposed",
    finish,
    issues,
    uncertainty: [],
  });
  return {
    forms: result.forms.map((form) => ({ ...form, provenance })),
    assemblies: result.assemblies,
    elementMaterials,
    issues,
  };
}
