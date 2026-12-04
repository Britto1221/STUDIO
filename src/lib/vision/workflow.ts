import type { Deliverable } from "./deliverables";

// Intent-driven scope. The scope follows what the user asked for, never the number of images:
// a plan can request a base model, a plan drawing, or a whole building. Pure code: no model call.

export const SIDES = ["front", "rear", "left", "right"] as const;
export type Side = (typeof SIDES)[number];
export type ViewKind = "plan" | "elevation" | "section" | "perspective" | "axonometric" | "detail" | "photo" | "unknown";
export type Reference = { view: ViewKind; side: Side | null };

export const SCOPES = [
  "concept_text", "base_model", "plan_drawing", "elevation", "section", "interior", "complete_building", "element_edit",
] as const;
export type Scope = (typeof SCOPES)[number];

export const STAGES = ["footprint", "floorLayout", "verticalGeometry", "openings", "facades", "roof", "materials", "reviewed"] as const;
export type Stage = (typeof STAGES)[number];
export type StageState = "established" | "partial" | "missing" | "not_required";

export type WorkflowInput = {
  /** Set by the planner when Gemini reads the request and the wording does not decide it. */
  scopeOverride?: Scope;
  instruction: string;
  deliverables: Deliverable[];
  references: Reference[];
  /** Fact keys the user has confirmed (project memory and answers). */
  confirmed: ReadonlySet<string>;
  /** A confirmed model already exists, so an edit can target one element. */
  hasModel: boolean;
};

// Explicit wording wins over the deliverable list, in both directions.
const PARTIAL_CUE = /\bbase model\b|\bfootprint\b|\bmassing\b|\bpreliminary\b|\bfloor ?layout only\b|\bonly (?:the |a )?(?:base|plan|footprint|floor ?plan|massing)\b/i;
const COMPLETE_CUE = /\b(?:complete|full|whole|entire|comprehensive)\b[^.]{0,40}\b(?:building|model|reconstruction|visuali[sz]ation|render|design)\b|\ball (?:four |4 )?(?:sides|elevations|fa[cç]ades?)\b/i;
const EDIT_CUE = /\b(?:only|just)\b[^.]{0,30}\b(?:change|move|resize|replace|remove|add|adjust|rename)\b|\b(?:change|move|resize|replace|remove|adjust) (?:only |just )?(?:the |this |that )/i;

const ELEVATION: Partial<Record<Deliverable, Side>> = {
  front_elevation: "front", rear_elevation: "rear", left_side_elevation: "left", right_side_elevation: "right",
};
const PLAN_2D: Deliverable[] = ["rendered_floor_plan", "rendered_site_plan", "top_view"];
const SECTION: Deliverable[] = ["architectural_section", "sectional_perspective"];
const INTERIOR_ONLY: Deliverable[] = ["interior_visualisation"];
const EXTERIOR: Deliverable[] = ["exterior_visualisation"];
const THREE_D: Deliverable[] = ["isometric_view", "axonometric_view", "exploded_axonometric", "aerial_view", "human_eye_perspective", "sectional_perspective"];

export type ScopeSource = "explicit" | "deliverable" | "default";

/** The scope and what decided it. Explicit wording beats the deliverable list, which beats the default. */
export function resolveScopeDetail(input: WorkflowInput): { scope: Scope; source: ScopeSource } {
  const { instruction, deliverables, references, hasModel } = input;
  if (references.length === 0) return { scope: "concept_text", source: "default" };
  if (hasModel && EDIT_CUE.test(instruction)) return { scope: "element_edit", source: "explicit" };
  const sides = new Set(deliverables.map((id) => ELEVATION[id]).filter((s): s is Side => Boolean(s)));
  if (deliverables.some((id) => INTERIOR_ONLY.includes(id)) && !deliverables.some((id) => EXTERIOR.includes(id))) {
    return { scope: "interior", source: "deliverable" };
  }
  if (PARTIAL_CUE.test(instruction)) {
    return { scope: deliverables.some((id) => PLAN_2D.includes(id)) ? "plan_drawing" : "base_model", source: "explicit" };
  }
  if (COMPLETE_CUE.test(instruction)) return { scope: "complete_building", source: "explicit" };
  if (deliverables.some((id) => EXTERIOR.includes(id)) || sides.size >= 3) return { scope: "complete_building", source: "deliverable" };
  if (deliverables.some((id) => SECTION.includes(id))) return { scope: "section", source: "deliverable" };
  if (sides.size > 0) return { scope: "elevation", source: "deliverable" };
  if (deliverables.some((id) => PLAN_2D.includes(id)) && !deliverables.some((id) => THREE_D.includes(id))) {
    return { scope: "plan_drawing", source: "deliverable" };
  }
  return { scope: "base_model", source: "default" };
}

export function resolveScope(input: WorkflowInput): Scope {
  return resolveScopeDetail(input).scope;
}

/** Sides the scope needs elevations or façade answers for. */
export function requiredSides(scope: Scope, deliverables: Deliverable[]): Side[] {
  if (scope === "complete_building") return [...SIDES];
  if (scope === "elevation") return SIDES.filter((side) => deliverables.some((id) => ELEVATION[id] === side));
  return [];
}

export function requiredStages(scope: Scope, deliverables: Deliverable[]): Stage[] {
  const picture = deliverables.some((id) => ["exterior_visualisation", "interior_visualisation", "human_eye_perspective", "aerial_view"].includes(id));
  switch (scope) {
    case "concept_text": return ["footprint", "verticalGeometry"];
    case "base_model": return ["footprint", "floorLayout"];
    case "plan_drawing": return ["footprint", "floorLayout"];
    case "elevation": return ["verticalGeometry", "facades"];
    case "section": return ["floorLayout", "verticalGeometry"];
    case "interior": return ["floorLayout", "openings", ...(picture ? ["materials" as const] : [])];
    case "complete_building": return ["footprint", "floorLayout", "verticalGeometry", "openings", "facades", "roof", "reviewed", ...(picture ? ["materials" as const] : [])];
    case "element_edit": return [];
  }
}

export type Evidence = {
  references: Reference[];
  confirmed: ReadonlySet<string>;
};

/** A façade is established by an elevation of that side, or by a confirmed answer for it. */
export function sideEstablished(side: Side, evidence: Evidence): boolean {
  return evidence.references.some((r) => r.view === "elevation" && r.side === side) || evidence.confirmed.has(`facade_${side}_confirmed`);
}

/** Establishes each stage from evidence only. A missing reference or confirmation is never assumed. */
export function stageStates(evidence: Evidence): Record<Stage, StageState> {
  const { references, confirmed } = evidence;
  const hasPlan = references.some((r) => r.view === "plan");
  const sidesEstablished = SIDES.filter((side) => sideEstablished(side, evidence)).length;
  const floors = confirmed.has("building_floor_count");
  const heights = confirmed.has("floor_floor_to_ceiling_height");
  const roof = confirmed.has("roof_form") || references.some((r) => r.view === "section");
  const materials = confirmed.has("materials_palette");
  return {
    footprint: hasPlan ? "established" : "missing",
    floorLayout: hasPlan ? "established" : "missing",
    verticalGeometry: floors && heights ? "established" : floors || heights ? "partial" : "missing",
    openings: sidesEstablished === SIDES.length ? "established" : hasPlan ? "partial" : "missing",
    facades: sidesEstablished === SIDES.length ? "established" : sidesEstablished > 0 ? "partial" : "missing",
    roof: roof ? "established" : "missing",
    materials: materials ? "established" : confirmed.has("materials_suggested") ? "partial" : "missing",
    reviewed: confirmed.has("model_reviewed") ? "established" : "missing",
  };
}

export type Completeness = {
  scope: Scope;
  states: Record<Stage, StageState>;
  required: Stage[];
  /** Required stages that are not established yet. */
  blocking: Stage[];
  /** True when the requested deliverable can be produced now. */
  ready: boolean;
  /** Assumptions the output must state: it is proportional when no dimensions are confirmed. */
  proportional: boolean;
};

export function completeness(input: WorkflowInput): Completeness {
  const scope = input.scopeOverride ?? resolveScope(input);
  const states = stageStates({ references: input.references, confirmed: input.confirmed });
  const required = requiredStages(scope, input.deliverables);
  const blocking = required.filter((stage) => states[stage] !== "established");
  const dimensioned = input.confirmed.has("building_dimensions") || input.confirmed.has("floor_floor_to_ceiling_height");
  return { scope, states, required, blocking, ready: blocking.length === 0, proportional: !dimensioned };
}
