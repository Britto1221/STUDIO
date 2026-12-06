import { z } from "zod";
import { convertGeometry } from "@/lib/geometry/units";
import { floorAreaSqm } from "@/lib/geometry/floor-area";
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
  daylight: DaylightNeed,
  acoustics: AcousticNeed,
  entry: z.boolean().optional(),
  adjacentTo: z.array(z.string().max(40)).max(12).optional(),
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
} {
  const findings: InspectionFinding[] = [];
  const model = convertGeometry(input, "m");
  const requestedArea = program.spaces
    .filter((s) => s.zone !== "outdoor")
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

  // Floor-plate coverage cannot establish that the required rooms were provided.
  const normalize = (label: string) => label.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const indexedLevels = [...(model.levels ?? [])].sort((a, b) => a.base - b.base);
  const roomKeys = new Set((model.rooms ?? []).map((room) =>
    `${indexedLevels.findIndex((level) => level.id === room.levelId)}:${normalize(room.label)}`));
  const unmapped = program.spaces.filter((space) => space.zone !== "outdoor" && space.category !== "outdoor" &&
    !roomKeys.has(`${space.level}:${normalize(space.name)}`));
  if (unmapped.length) {
    const names = unmapped.slice(0, 6).map(({ name }) => name).join(", ");
    findings.push({
      category: "spatial-proportion",
      severity: "note",
      message: `Room-level fulfilment remains unverified for ${unmapped.length} planned space(s) without a matching named room on the planned storey: ${names}.`,
      elementIds: [],
      basis: "inferred",
    });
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

  // Entry portals connecting exterior site to interior spaces
  const hasEntry = model.openings.some((o) => o.kind === "door" || o.kind === "passage");
  if (!hasEntry && program.spaces.some((s) => s.category === "arrival" || s.entry)) {
    findings.push({
      category: "opening-host",
      severity: "issue",
      message: "No entrance door or passage is represented in the model; verify the route from the site to the arrival foyer.",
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

  return { ok: findings.every((f) => f.severity === "note"), findings, coverageRatio };
}
