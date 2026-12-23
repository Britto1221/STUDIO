import { z } from "zod";
import { convertGeometry } from "@/lib/geometry/units";
import { floorAreaSqm } from "@/lib/geometry/floor-area";
import { distanceToSegment, isSelfIntersecting, pointInPolygon, polygonArea, segmentsIntersect } from "@/lib/geometry/validate";
import { roomBoundary, roomOverlap, siteAreaFits } from "@/lib/geometry/room-boundary";
import { seatingCapacity } from "@/lib/geometry/component-schema";
import { wallPath } from "@/lib/geometry/wall-path";
import type { InspectionFinding } from "@/lib/architecture/inspect";
import type { Geometry } from "./schemas";

/**
 * General-purpose functional Spatial Program representation.
 *
 * Captured before 3D geometry synthesis so the AI reasons through functional zoning,
 * adjacency, circulation, vertical cores, daylighting, acoustics, and multi-scale detailing
 * (Levels 1-5) for any unfamiliar building typology without hardcoded templates.
 */

export const SpatialZone = z.enum(["public", "semi-public", "restricted", "service", "outdoor"]);
export const SpatialCategory = z.enum(["arrival", "circulation", "assembly", "program", "service", "outdoor"]);
export const DaylightNeed = z.enum(["high", "filtered", "controlled", "minimal"]);
export const AcousticNeed = z.enum(["open", "buffered", "isolated"]);

export const SpatialSpace = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  name: z.string().trim().min(1).max(80),
  category: SpatialCategory,
  zone: SpatialZone,
  level: z.number().int().min(0).max(12),
  targetAreaM2: z.number().positive().max(200_000),
  minHeightM: z.number().positive().max(120).optional(),
  minimumSeats: z.number().int().min(1).max(100_000).optional().describe("Physical seats required in this space, when the brief specifies seating capacity."),
  daylight: DaylightNeed,
  acoustics: AcousticNeed,
  entry: z.boolean().optional(),
  adjacentTo: z.array(z.string().max(40)).max(12).optional().describe("Stable ids of spaces requiring a direct door or passage connection."),
  interiorElements: z.array(z.string().trim().min(1).max(60)).max(16).optional(),
  provenance: z.enum(["confirmed", "observed", "inferred", "proposed"]).default("proposed"),
});
export type SpatialSpace = z.infer<typeof SpatialSpace>;

export const SpatialProgram = z.object({
  typology: z.string().trim().min(1).max(80),
  intent: z.string().trim().min(1).max(300),
  siteContext: z.string().trim().min(1).max(240),
  spaces: z.array(SpatialSpace).min(1).max(60),
  circulation: z.object({
    primarySpine: z.string().trim().min(1).max(200),
    verticalCores: z.array(z.string().trim().min(1).max(60)).max(12),
    entrances: z.array(z.string().trim().min(1).max(60)).max(12),
  }),
  hierarchy: z.object({
    level1Site: z.string().trim().min(1).max(200),
    level2Massing: z.string().trim().min(1).max(200),
    level3Structure: z.string().trim().min(1).max(200),
    level4Envelope: z.string().trim().min(1).max(200),
    level5Detailing: z.string().trim().min(1).max(200),
  }),
});
export type SpatialProgram = z.infer<typeof SpatialProgram>;

export type SpaceFulfillment = { id: string; name: string; level: number; roomId?: string; siteAreaId?: string; areaM2?: number; seats?: number; missing: string[] };

/** Validate topological coherence of a proposed SpatialProgram before geometry compilation. */
export function validateSpatialProgram(program: SpatialProgram): { ok: boolean; issues: string[] } {
  const issues: string[] = [];
  const ids = new Set<string>();
  const levels = new Set<number>();

  for (const space of program.spaces) {
    if (ids.has(space.id)) issues.push(`Duplicate space id "${space.id}".`);
    ids.add(space.id);
    levels.add(space.level);
  }
  for (const space of program.spaces) {
    for (const adj of space.adjacentTo ?? []) {
      if (adj === space.id) issues.push(`Space "${space.name}" cannot be adjacent to itself.`);
      if (!ids.has(adj)) issues.push(`Space "${space.name}" cites missing adjacent space "${adj}".`);
    }
  }
  if (!program.spaces.some((s) => s.entry || s.category === "arrival") && !program.circulation.entrances.length) {
    issues.push("Spatial program defines no arrival or entry zone connecting exterior site to interior.");
  }
  if (levels.size > 1 && program.circulation.verticalCores.length === 0) {
    issues.push("Multi-level spatial program defines no vertical circulation core (stairs, lifts, or ramps).");
  }
  return { ok: issues.length === 0, issues };
}

/** Check whether a compiled 3D Geometry model satisfies its planned SpatialProgram. */
export function evaluateSpatialFulfillment(program: SpatialProgram, input: Geometry): {
  ok: boolean;
  findings: InspectionFinding[];
  coverageRatio: number;
  spaces: SpaceFulfillment[];
} {
  const findings: InspectionFinding[] = [];
  const model = convertGeometry(input, "m");
  const isOutdoor = (space: SpatialSpace) => space.zone === "outdoor" || space.category === "outdoor";
  const isGradeEntry = (space: SpatialSpace) => space.level === 0 && (space.entry || space.category === "arrival");
  const requestedArea = program.spaces
    .filter((space) => !isOutdoor(space))
    .reduce((sum, s) => sum + s.targetAreaM2, 0);
  const actualArea = floorAreaSqm(model);
  const rawCoverageRatio = actualArea / Math.max(requestedArea, 1);
  const coverageRatio = Number(rawCoverageRatio.toFixed(2));

  if (requestedArea > 10 && rawCoverageRatio < 0.35) {
    findings.push({
      category: "spatial-proportion",
      severity: "issue",
      message: `Compiled interior floor plate (${Math.round(actualArea)} m²) covers less than 35% of the requested spatial program (${Math.round(requestedArea)} m²).`,
      elementIds: (model.slabs ?? []).map((s) => s.id),
      basis: "inferred",
    });
  }

  const normalize = (label: string) => label.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const indexedLevels = [...(model.levels ?? [])].sort((a, b) => a.base - b.base);
  const rooms = (model.rooms ?? []).flatMap((room) => {
    const outline = room.outline ?? model.slabs?.find(({ id }) => id === room.slabId)?.outline;
    const boundary = outline && roomBoundary(model, room.levelId, outline);
    return boundary && outline ? [{ ...room, outline, boundary }] : [];
  });
  const portals = model.openings.flatMap((opening) => {
    if ((opening.kind !== "door" && opening.kind !== "passage") || opening.sill > 0.05) return [];
    const wall = model.walls.find(({ id }) => id === opening.wallId);
    if (!wall) return [];
    const path = wallPath(wall);
    return [{ wallId: wall.id, levelId: wall.levelId, at: path.frame((opening.offset + opening.width / 2) / path.length).point,
      start: path.frame(opening.offset / path.length).point, end: path.frame((opening.offset + opening.width) / path.length).point }];
  });
  const touchesBoundary = (outline: Geometry["floor"], portal: (typeof portals)[number]) =>
    outline.some((start, i) => distanceToSegment(portal.at, start, outline[(i + 1) % outline.length]) <= 0.05);
  const onRoomBoundary = (room: (typeof rooms)[number], portal: (typeof portals)[number]) =>
    room.levelId === portal.levelId && room.boundary.wallIds.includes(portal.wallId) && touchesBoundary(room.outline, portal);
  const claimed = new Set<string>();
  const assigned = program.spaces.map((space) => {
    const level = indexedLevels[space.level];
    const room = isOutdoor(space) ? undefined : rooms.find((candidate) => !claimed.has(candidate.id) && candidate.levelId === level?.id &&
      (candidate.programSpaceId ? candidate.programSpaceId === space.id : normalize(candidate.label) === normalize(space.name)));
    const site = isOutdoor(space) && level ? model.slabs?.find((slab) => slab.role === "site" && slab.spaceId === space.id &&
      (space.level === 0 ? !slab.levelId || slab.levelId === level.id : slab.levelId === level.id) &&
      (space.level === 0 ? siteAreaFits({ ...model, slabs: model.slabs?.filter(({ id }) => id !== slab.id) }, space.id, slab.outline)
        : Math.abs(slab.base - level.base) < 0.01 && !isSelfIntersecting(slab.outline) && Math.abs(polygonArea(slab.outline)) > 0.01 &&
          model.slabs?.some((plate) => !plate.role && plate.levelId === level.id &&
          roomOverlap(slab.outline, plate.outline, plate.holes) >= Math.abs(polygonArea(slab.outline)) - 0.01) &&
          !rooms.some((inside) => inside.levelId === level.id && roomOverlap(slab.outline, inside.outline) > 0.01))) : undefined;
    if (room) claimed.add(room.id);
    return { space, level, room, site };
  });
  const edges = new Map<string, Set<string>>(assigned.map(({ space }) => [space.id, new Set()]));
  const connect = (ids: string[]) => {
    if (ids.length !== 2) return;
    edges.get(ids[0])?.add(ids[1]);
    edges.get(ids[1])?.add(ids[0]);
  };
  const atPortal = ({ room, site, level }: (typeof assigned)[number], portal: (typeof portals)[number]) =>
    room ? onRoomBoundary(room, portal) : Boolean(site && portal.levelId === level?.id && touchesBoundary(site.outline, portal));
  const entries = new Set<string>();
  for (const portal of portals) {
    const nearby = assigned.filter((item) => atPortal(item, portal));
    const entry = nearby.find(({ room, space }) => room && isGradeEntry(space) &&
      model.slabs?.some((slab) => slab.levelId === room.levelId && !slab.role && touchesBoundary(slab.outline, portal)) &&
      !rooms.some((other) => room.id !== other.id && onRoomBoundary(other, portal)));
    if (entry) entries.add(entry.space.id);
    connect(nearby.map(({ space }) => space.id));
  }
  for (const stair of model.stairs ?? []) {
    const start = stair.path[0], end = stair.path.at(-1), penultimate = stair.path.at(-2);
    if (!start || !end || !penultimate || !stair.fromLevelId || !stair.toLevelId) continue;
    const upperOpening = model.slabs?.some((slab) => slab.levelId === stair.toLevelId && !slab.role &&
      slab.holes?.some((hole) => pointInPolygon(end, hole)));
    if (!upperOpening) continue;
    const atLanding = (levelId: string, point: Geometry["floor"][number]) => assigned.filter(({ room }) => room?.levelId === levelId &&
      (pointInPolygon(point, room.outline) || room.outline.some((a, i) => distanceToSegment(point, a, room.outline[(i + 1) % room.outline.length]) <= 0.05)));
    const run = Math.hypot(end[0] - penultimate[0], end[1] - penultimate[1]);
    if (!run) continue;
    const lower = atLanding(stair.fromLevelId, start);
    const upper = atLanding(stair.toLevelId, end);
    if (!upper.length) {
      const landing: Geometry["floor"][number] = end.map((axis, i) => axis + (axis - penultimate[i]) * stair.width / run) as Geometry["floor"][number];
      upper.push(...atLanding(stair.toLevelId, landing).filter(({ room }) => room &&
        portals.some((portal) => onRoomBoundary(room, portal) && segmentsIntersect(end, landing, portal.start, portal.end))));
    }
    if (lower.length === 1 && upper.length === 1) connect([lower[0].space.id, upper[0].space.id]);
  }
  const reachable = new Set(entries);
  for (const id of reachable) for (const next of edges.get(id) ?? []) reachable.add(next);
  const spaces = assigned.map(({ space, level, room, site }): SpaceFulfillment => {
    const missing: string[] = [];
    const outline = room ? room.outline : site?.outline;
    const areaM2 = room ? room.boundary.area : site ? Math.abs(polygonArea(site.outline)) : undefined;
    const isInside = (at: Geometry["floor"][number], levelId?: string) => Boolean(outline &&
      (levelId ?? indexedLevels[0]?.id) === level?.id && pointInPolygon(at, outline));
    const components = (model.forms ?? []).filter((item) => item.kind === "component" && isInside(item.center, item.levelId));
    const seats = space.minimumSeats !== undefined ? components.reduce((total, item) => total +
      (item.kind === "component" && item.component.type === "seating" ? seatingCapacity(item.component) : 0), 0) : undefined;
    if (!outline) missing.push(isOutdoor(space) ? "verified outdoor area on the planned storey" : "enclosed room on the planned storey");
    else {
      if ((areaM2 ?? 0) + 0.01 < space.targetAreaM2) missing.push(`target area ${space.targetAreaM2} m²`);
      if (room && space.minHeightM !== undefined && (level?.height ?? 0) + 0.01 < space.minHeightM) missing.push(`height of at least ${space.minHeightM} m`);
      if (room && rooms.some((other) => other.id !== room.id && other.levelId === room.levelId && roomOverlap(room.outline, other.outline) > 0.01)) {
        missing.push("non-overlapping room boundary");
      }
      if (room && isGradeEntry(space) && !entries.has(space.id)) missing.push("entrance from outside");
      if ((room || site) && entries.size && !reachable.has(space.id)) missing.push("connected route from a modelled entrance");
      for (const id of space.adjacentTo ?? []) {
        const other = assigned.find((item) => item.space.id === id);
        const connected = edges.get(space.id)?.has(id);
        if (!connected) {
          missing.push(`direct connection to ${other?.space.name ?? id}`);
        }
      }
      const interiorLabels = [
        ...model.furniture.filter((item) => isInside([item.x, item.y]))
          .map((item) => item.label ?? item.id),
        ...components.flatMap((item) => item.kind === "component" ? [item.label, item.component.type, "shape" in item.component ? String(item.component.shape) : ""] : []),
      ].map(normalize);
      for (const item of space.interiorElements ?? []) {
        const name = normalize(item);
        if (!interiorLabels.includes(name)) missing.push(`interior element ${item}`);
      }
      if (space.minimumSeats !== undefined && (seats ?? 0) < space.minimumSeats) missing.push(`at least ${space.minimumSeats} modelled seats (${seats ?? 0} found)`);
    }
    return { id: space.id, name: space.name, level: space.level,
      ...(room ? { roomId: room.id } : {}), ...(site ? { siteAreaId: site.id } : {}),
      ...(areaM2 !== undefined ? { areaM2: Number(areaM2.toFixed(2)) } : {}), ...(seats !== undefined ? { seats } : {}), missing };
  });
  const unmapped = assigned.filter(({ space, room }) => !room && !isOutdoor(space)).map(({ space }) => space);
  if (unmapped.length) {
    const names = unmapped.slice(0, 6).map(({ name }) => name).join(", ");
    findings.push({
      category: "spatial-proportion",
      severity: "issue",
      message: `Room-level fulfilment remains unverified for ${unmapped.length} planned space(s) without a matching enclosed room on the planned storey: ${names}.`,
      elementIds: [],
      basis: "inferred",
    });
  }
  for (const space of spaces.filter(({ missing, roomId }) => (roomId || missing[0]?.startsWith("enclosed room") === false) && missing.length)) {
    findings.push({ category: "spatial-proportion", severity: "issue", message: `${space.name} still needs ${space.missing.slice(0, 4).join(", ")}.`,
      elementIds: [space.roomId ?? space.siteAreaId].filter((id): id is string => Boolean(id)), basis: "inferred" });
  }

  const levelsInProgram = new Set(program.spaces.map((s) => s.level));
  const modelStoreys = model.levels?.length ?? 1;
  if (levelsInProgram.size > 1 && modelStoreys < levelsInProgram.size) {
    findings.push({
      category: "inconsistent-levels",
      severity: "issue",
      message: `Spatial program spans ${levelsInProgram.size} levels, but the compiled model only builds ${modelStoreys} storey level${modelStoreys === 1 ? "" : "s"}.`,
      elementIds: (model.levels ?? []).map((l) => l.id),
      basis: "inferred",
    });
  }

  // Multi-level circulation connectivity
  const hasVerticalCirculation = (model.stairs?.length ?? 0) > 0
    || (model.forms ?? []).some((f) => f.role === "core");
  if ((levelsInProgram.size > 1 || program.circulation.verticalCores.length > 0) && !hasVerticalCirculation) {
    findings.push({
      category: "blocked-circulation",
      severity: "issue",
      message: "Spatial program specifies vertical circulation cores, but no stairs, cores, or ramps exist in the compiled model.",
      elementIds: [],
      basis: "inferred",
    });
  }

  // Accessible route / ramp check when explicitly called for in the programme
  const needsRampOrLift = /\b(?:accessible|wheelchair|step-free|ramp)\b/i.test([
    program.circulation.primarySpine,
    ...program.circulation.verticalCores,
    ...program.circulation.entrances,
    ...program.spaces.flatMap((s) => [s.name, ...(s.interiorElements ?? [])]),
  ].join(" "));
  const hasRampOrCore = (model.forms ?? []).some((f) => f.role === "core" || (f.kind === "component" && f.component.type === "ramp"));
  if (needsRampOrLift && !hasRampOrCore) {
    findings.push({
      category: "blocked-circulation",
      severity: "issue",
      message: "Programme specifies accessible or ramped circulation, but no accessible ramp or lift core exists in the model.",
      elementIds: [],
      basis: "inferred",
    });
  }

  // Entry portals connecting exterior site to interior spaces
  if (entries.size === 0 && (program.spaces.some(isGradeEntry) ||
    (program.circulation.entrances.length > 0 && assigned.some(({ room }) => room)))) {
    findings.push({
      category: "opening-host",
      severity: "issue",
      message: "No door or passage connects the site to a mapped ground-floor entrance or arrival space.",
      elementIds: [],
      basis: "proposed",
    });
  }

  // Interior furnishing / functional fixtures (screens, seating, counters, partitions, exhibits)
  const expectedInterior = program.spaces.some((s) => (s.interiorElements?.length ?? 0) > 0);
  const interiorForms = (model.forms ?? []).filter((f) =>
    ["fixture", "seating", "screen", "colonnade", "arcade", "bridge", "atrium"].includes(f.role)
    || (f.kind === "component" && f.component.type === "seating"));
  if (expectedInterior && interiorForms.length === 0 && model.furniture.length === 0) {
    findings.push({
      category: "missing-detail",
      severity: "issue",
      message: "Spatial program requires interior equipment/seating/fixtures, but the model contains an empty envelope shell.",
      elementIds: [],
      basis: "proposed",
    });
  }

  return { ok: spaces.every(({ missing }) => !missing.length) && findings.every((f) => f.severity === "note"), findings, coverageRatio, spaces };
}
