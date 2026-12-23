import { isConfirmed, preserveConfirmed } from "./canonical";
import { changedTargets } from "./operations";
import type { Geometry } from "@/lib/vision/schemas";

/**
 * Four-tier architectural geometry classification built strictly on top of Studio's
 * canonical Geometry schema and existing provenance flags (no parallel representation).
 */
export type GeometryTier = "verified" | "inferred" | "generated" | "decorative";

export type TierSummary = {
  verified: string[];
  inferred: string[];
  generated: string[];
  decorative: string[];
  counts: Record<GeometryTier, number>;
};

export type ProtectedGeometryCheck = {
  ok: boolean;
  lostConfirmed: string[];
  modifiedVerified: string[];
  modifiedSiteEvidence: boolean;
  preservedCount: number;
};

const DECORATIVE_COMPONENT_TYPES = new Set([
  "furniture",
  "fixture",
  "seating",
  "landscape",
  "plant",
  "tree",
  "ornament",
]);

function isDecorativeForm(form: NonNullable<Geometry["forms"]>[number]): boolean {
  if (form.role === "landscape" || form.role === "ornament") return true;
  if (form.kind === "component" && DECORATIVE_COMPONENT_TYPES.has(form.component.type)) return true;
  return false;
}

/**
 * Classifies one canonical element into:
 * - `verified`: confirmed by user drawings, explicit dimensions, or approved decisions
 * - `inferred`: observed/inferred/local readings from incomplete source evidence
 * - `generated`: proposed/suggested structural or architectural geometry
 * - `decorative`: furniture, vegetation, environmental props, and presentation objects
 */
export function classifyGeometryTier(
  provenance: string | undefined,
  options: { decorative?: boolean } = {},
): GeometryTier {
  if (provenance === "confirmed") return "verified";
  if (options.decorative) return "decorative";
  if (provenance === "observed" || provenance === "inferred" || provenance === "local") return "inferred";
  return "generated";
}

/** Summarizes every element in a canonical Geometry model by its protection tier. */
export function summarizeGeometryTiers(model: Geometry): TierSummary {
  const summary: TierSummary = {
    verified: [],
    inferred: [],
    generated: [],
    decorative: [],
    counts: { verified: 0, inferred: 0, generated: 0, decorative: 0 },
  };
  const push = (tier: GeometryTier, id: string) => {
    summary[tier].push(id);
    summary.counts[tier] += 1;
  };

  for (const wall of model.walls) push(classifyGeometryTier(wall.provenance), wall.id);
  for (const opening of model.openings) push(classifyGeometryTier(opening.provenance), opening.id);
  for (const slab of model.slabs ?? []) push(classifyGeometryTier(slab.provenance), slab.id);
  for (const stair of model.stairs ?? []) push(classifyGeometryTier(stair.provenance), stair.id);
  for (const pergola of model.pergolas ?? []) push(classifyGeometryTier(pergola.provenance), pergola.id);
  for (const col of model.columns ?? []) push(classifyGeometryTier(col.provenance), col.id);
  for (const form of model.forms ?? []) {
    push(classifyGeometryTier(form.provenance, { decorative: isDecorativeForm(form) }), form.id);
  }
  for (const item of model.furniture) push("decorative", item.id);
  if (model.siteEvidence?.provenance === "confirmed") push("verified", "siteEvidence");
  return summary;
}

/**
 * Verifies that a candidate revision preserves all verified/confirmed geometry
 * (dimensions, wall positions, thicknesses, floor elevations, openings, site boundary)
 * unless explicitly listed in `allowedRemovals` by a user-confirmed action.
 */
export function verifyProtectedGeometry(
  before: Geometry,
  after: Geometry,
  allowedRemovals: readonly string[] = [],
): ProtectedGeometryCheck {
  const preserved = preserveConfirmed(before, after, allowedRemovals);
  const changed = changedTargets(before, after);
  const allowed = new Set(allowedRemovals);

  const modifiedVerified = changed.filter((id) => {
    if (allowed.has(id)) return false;
    if (id === "siteEvidence") return before.siteEvidence?.provenance === "confirmed";
    if (id === "roof") return before.roof.provenance === "confirmed";
    if (id === "facade") return before.facade?.provenance === "confirmed";
    return isConfirmed(before, id);
  });

  const beforeSummary = summarizeGeometryTiers(before);
  return {
    ok: preserved.ok && modifiedVerified.length === 0,
    lostConfirmed: preserved.lost,
    modifiedVerified,
    modifiedSiteEvidence: modifiedVerified.includes("siteEvidence"),
    preservedCount: Math.max(0, beforeSummary.counts.verified - modifiedVerified.length - preserved.lost.length),
  };
}
