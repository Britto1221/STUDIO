import { DELIVERY_PROFILES, isSheetDeliverable, type Deliverable } from "./deliverables";

/**
 * Hybrid rendering: pick the method that can actually deliver each request.
 * Generative models are good at atmosphere and poor at exact geometry and text, so
 * geometry-bound and text-bound work goes to deterministic engines where possible.
 */
export const RENDER_METHODS = {
  plan_styling: {
    label: "Colour the drawing in Studio K",
    detail: "Fills, textures and soft shadows are painted onto your original linework. Walls, openings and room shapes stay exactly where they are.",
  },
  geometry_reference: {
    label: "3D reference from confirmed dimensions",
    detail: "The simple model is drawn to your confirmed dimensions in a fixed camera or orthographic view, so proportions stay consistent between views.",
  },
  presentation_sheet: {
    label: "Presentation sheet layout",
    detail: "Text, scale and layout are set as editable type and vector graphics, so wording and sheet dimensions stay accurate.",
  },
  generative_prompt: {
    label: "Enhanced prompt for an image model",
    detail: "Best for photorealism, mood and materials. External image models treat constraints and references as guidance and may still change geometry.",
  },
} as const;
export type RenderMethod = keyof typeof RENDER_METHODS;

export type RenderStep = { method: RenderMethod; role: "primary" | "support"; reason: string };
export type RenderPlan = { primary: RenderMethod; steps: RenderStep[]; note?: string };

const PLAN_KINDS = ["floor_plan", "site_plan", "landscape_layout"];
const ORTHO_FAMILIES = new Set(["elevation", "section", "diagram"]);

export function planRendering({ deliverables, imageKind, geometryReady, planStyleAvailable }: {
  deliverables: Deliverable[];
  imageKind: string;
  /** A validated model exists (session, spec or project). */
  geometryReady: boolean;
  /** Deterministic plan styling supports this drawing and request. */
  planStyleAvailable: boolean;
}): RenderPlan {
  const steps: RenderStep[] = [];
  const add = (method: RenderMethod, reason: string) => {
    if (!steps.some((s) => s.method === method)) steps.push({ method, role: steps.length ? "support" : "primary", reason });
  };
  const families = new Set(deliverables.map((id) => DELIVERY_PROFILES[id].family));
  let note: string | undefined;

  if (deliverables.some(isSheetDeliverable)) {
    add("presentation_sheet", "The request is a sheet, where text and layout must be exact.");
  }
  if (planStyleAvailable && PLAN_KINDS.includes(imageKind) && families.has("plan")) {
    add("plan_styling", "The source is a plan drawing, so its geometry can be kept exactly while it is rendered.");
  }
  if ([...families].some((f) => ORTHO_FAMILIES.has(f)) || (families.has("plan") && !PLAN_KINDS.includes(imageKind))) {
    if (geometryReady) add("geometry_reference", "Orthographic and parallel views depend on exact proportions.");
    else note = "An orthographic view needs exact proportions. Confirm the main dimensions to build a 3D reference instead of relying on an image model.";
  }
  if (families.has("picture") && geometryReady) {
    add("generative_prompt", "Perspective visualisation needs materials, light and atmosphere.");
    add("geometry_reference", "A capture of the 3D reference gives the image model a fixed camera and massing to follow.");
  }
  // Prompts remain available everywhere: as primary for pictures and illustrations,
  // as an optional finishing step after a deterministic result.
  add("generative_prompt", steps.length
    ? "Optional: use the prepared result as a reference for a more atmospheric image."
    : "Photorealistic and creative images are best produced by an image model.");
  return { primary: steps[0].method, steps, note };
}
