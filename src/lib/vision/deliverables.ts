import type { ReferenceView } from "@/lib/geometry/camera-views";
import type { PlanStyle } from "@/lib/image-processing/plan-style";

export const DELIVERABLES = [
  "rendered_floor_plan", "rendered_site_plan", "top_view", "front_elevation", "rear_elevation",
  "left_side_elevation", "right_side_elevation", "architectural_section", "sectional_perspective",
  "isometric_view", "axonometric_view", "exploded_axonometric", "aerial_view", "human_eye_perspective",
  "interior_visualisation", "exterior_visualisation", "concept_sketch", "form_evolution_diagram",
  "concept_sheet", "site_analysis_sheet", "material_study_sheet", "competition_sheet", "portfolio_sheet",
] as const;
export type Deliverable = typeof DELIVERABLES[number];
export const PROJECT_GEOMETRY_KEY = "building.geometry.reference";

export const SHEET_DELIVERABLES = ["concept_sheet", "site_analysis_sheet", "material_study_sheet", "competition_sheet", "portfolio_sheet"] as const;
export type SheetDeliverable = typeof SHEET_DELIVERABLES[number];
export const SHEET_SECTIONS = ["concept", "keywords", "problem", "objectives", "form_evolution", "climate", "zoning", "spatial_intent",
  "site_context", "plans", "sections_elevations", "exterior", "interior", "materials", "colours", "annotations"] as const;

const family = {
  plan: "Use a strict overhead orthographic projection on a quiet background. Set cut lines darkest and furniture, textures and annotations lighter. Keep labels legible and registered to the drawing. Use restrained fills and shadows that leave the linework clear.",
  elevation: "Use a straight-on orthographic projection on a neutral background. Match the source framing and keep heights and levels aligned. Use heavier silhouettes and lighter detail lines, restrained material shading and legible level annotations.",
  section: "Distinguish cut, near and far elements with line weight and soft tone. Keep verified dimensions legible. Use a simple background, with surface treatments subordinate to section information.",
  diagram: "Use an uncluttered background, consistent line weights and a restrained palette. Keep labels short and readable. Use shadows only to explain depth, and align repeated views.",
  picture: "Choose framing that shows the requested architecture clearly. Use source-supported materials, palette, depth and lighting. Keep any annotations outside the image and make the building the visual priority.",
  sheet: "Compose an editable sheet using a consistent grid, concise typography, one primary image, a restrained palette and clear captions. Use consistent line weights and neutral backgrounds. Label view types and use scales and technical annotations only when verified.",
} as const;

type Profile = { label: string; aliases: RegExp; family: keyof typeof family; view?: ReferenceView; protect: string; evidence: string };

export const DELIVERY_PROFILES: Record<Deliverable, Profile> = {
  rendered_floor_plan: { label: "Rendered floor plan", aliases: /\b(?:rendered?\s+)?floor[- ]?plans?\b/gi, family: "plan", view: "top",
    protect: "Retain the footprint, wall positions and thickness, openings and door swings, windows, columns, room proportions, furniture, sanitary fixtures, stairs and circulation.",
    evidence: "Use dimensioned plan linework and visible opening symbols. Leave unshown heights and façade information unspecified." },
  rendered_site_plan: { label: "Rendered site plan", aliases: /\b(?:rendered?\s+)?site[- ]?plans?\b/gi, family: "plan", view: "top",
    protect: "Keep the site boundary, north orientation, building footprints, access, paths, contours and planting shown in the source.",
    evidence: "Use the site plan or survey for boundaries, topography and access. Leave unverified north, gradients and vegetation unspecified." },
  top_view: { label: "Top view", aliases: /\btop(?:[- ]down)? views?\b|\boverhead orthographic\b|\borthographic overhead\b/gi, family: "plan", view: "top",
    protect: "Keep the plan outline, orientation, levels and observed openings. Distinguish visible overhead surfaces from cut-plan linework.",
    evidence: "Identify missing roof and canopy information before depicting overhead surfaces." },
  front_elevation: { label: "Front elevation", aliases: /\b(?:front|street[- ]facing) elevations?\b|\bfront orthographic\b|\b(?:front|street) fa[cç]ade elevations?\b/gi, family: "elevation", view: "front",
    protect: "Keep the front entry, roof silhouette, storey levels and opening alignment.",
    evidence: "Use the confirmed front façade. A different façade or a single perspective may leave front details unresolved." },
  rear_elevation: { label: "Rear elevation", aliases: /\b(?:rear|back) elevations?\b|\brear orthographic\b/gi, family: "elevation", view: "rear",
    protect: "Keep rear openings, roof intersections, visible services and floor levels.",
    evidence: "Use a rear drawing or confirmed rear specifications. Front views leave rear details unknown." },
  left_side_elevation: { label: "Left-side elevation", aliases: /\bleft(?:[- ]side)? elevations?\b|\bleft[- ]side orthographic\b/gi, family: "elevation", view: "left",
    protect: "Keep left-side openings, setbacks and eave alignment.",
    evidence: "Establish left relative to the confirmed front. Ask for a left-side reference only if crucial details are missing." },
  right_side_elevation: { label: "Right-side elevation", aliases: /\bright(?:[- ]side)? elevations?\b|\bright[- ]side orthographic\b/gi, family: "elevation", view: "right",
    protect: "Keep right-side openings, setbacks and eave alignment.",
    evidence: "Establish right relative to the confirmed front. Ask for missing right-side information only when it matters." },
  architectural_section: { label: "Architectural section", aliases: /\b(?:architectural|longitudinal|cross|building|orthographic)[- ]sections?\b|\bsection [a-z][-–][a-z]\b|\b(?:draw|render|create|prepare|show|produce) (?:an? )?sections?\b/gi, family: "section", view: "section",
    protect: "Use an orthographic section. Preserve the confirmed cut line, floor levels, structural depth and openings across the cut.",
    evidence: "Use a section marker or confirmed plane and levels. Hidden construction details remain unknown." },
  sectional_perspective: { label: "Sectional perspective", aliases: /\bsection(?:al)? perspectives?\b|\bperspective cutaways?\b|\bcutaway perspectives?\b/gi, family: "section", view: "sectional-perspective",
    protect: "Use a perspective camera at the confirmed cut. Keep floor levels, room relationships and openings continuous past the cut.",
    evidence: "Establish the cut and visible depth from supplied evidence. Leave hidden rooms and construction layers unresolved." },
  isometric_view: { label: "Isometric view", aliases: /\bisometric(?: views?)?\b/gi, family: "diagram", view: "isometric",
    protect: "Use an isometric parallel projection. Keep all axes consistently scaled and preserve dimensions and adjacency.",
    evidence: "Show only volumes supported by the drawings. Unseen faces remain unresolved." },
  axonometric_view: { label: "Axonometric view", aliases: /\baxonometric(?: views?)?\b|\baxo(?: views?)?\b/gi, family: "diagram", view: "isometric",
    protect: "Use parallel projection with consistent axes. Keep building relationships and levels fixed.",
    evidence: "Use confirmed roof, opening and storey information. Flag unshown faces and hidden volumes." },
  exploded_axonometric: { label: "Exploded axonometric", aliases: /\bexploded (?:axonometric|isometric|axo)(?: views?)?\b/gi, family: "diagram", view: "isometric",
    protect: "Separate documented assemblies along a common axis. Keep each piece at the same scale and preserve its footprint and alignment.",
    evidence: "Separate confirmed assemblies from explicitly conceptual layers. Leave unspecified structural systems unknown." },
  aerial_view: { label: "Aerial view", aliases: /\baerial(?: views?| perspectives?)?\b|\bbird['’]?s[- ]eye(?: views?)?\b|\bdrone view\b/gi, family: "picture", view: "aerial",
    protect: "Use an elevated oblique camera. Keep site orientation, footprint, roof form, access and context fixed.",
    evidence: "Roof and site information require evidence beyond a ground-level perspective." },
  human_eye_perspective: { label: "Human-eye perspective", aliases: /\b(?:human[- ]eye|eye[- ]level|pedestrian[- ]level|human[- ]height)(?: views?| perspectives?)?\b/gi, family: "picture", view: "human-eye",
    protect: "Use eye-level perspective. Keep camera position, nearby geometry and opening proportions consistent.",
    evidence: "Use a confirmed viewpoint. Leave exact eye height unspecified when it is unknown." },
  interior_visualisation: { label: "Interior visualisation", aliases: /\binterior (?:visuali[sz]ations?|renders?|perspectives?|views?)\b|\b(?:render|visuali[sz]e) (?:the |an? )?interior\b/gi, family: "picture", view: "human-eye",
    protect: "Keep room proportions, entry and window locations, furniture and fixed fixtures. Change only the requested surfaces.",
    evidence: "Identify the room and orientation. Unseen walls, fixtures and details stay unspecified." },
  exterior_visualisation: { label: "Exterior visualisation", aliases: /\bexterior (?:visuali[sz]ations?|renders?|perspectives?|views?)\b|\b(?:render|visuali[sz]e) (?:the |an? )?exterior\b/gi, family: "picture", view: "human-eye",
    protect: "Keep massing, roofline, storey count, frontage, openings and site relationship. Change only the requested treatment.",
    evidence: "Use supplied viewpoints and materials. Identify unseen façades and roof areas." },
  concept_sketch: { label: "Concept sketch", aliases: /\bconcept(?:ual)? sketch(?:es)?\b/gi, family: "diagram",
    protect: "Show the design idea with restrained sketch marks and label conceptual gestures distinctly from confirmed geometry.",
    evidence: "Use the confirmed brief. Include verified dimensions, structure and site claims only." },
  form_evolution_diagram: { label: "Form evolution diagram", aliases: /\b(?:form|massing)[- ]evolution(?: diagrams?)?\b|\bform development diagrams?\b/gi, family: "diagram", view: "isometric",
    protect: "Show massing steps in the same projection, orientation and scale. Keep the final confirmed massing recognizable.",
    evidence: "Use supplied stages or clearly label proposed stages as conceptual." },
  concept_sheet: { label: "Concept sheet", aliases: /\bconcept(?:ual)? (?:presentation )?(?:sheets?|boards?)\b/gi, family: "sheet",
    protect: "Lead with the concept statement, key ideas and form evolution. Keep circulation and spatial relationships intact.",
    evidence: "Use the confirmed concept and actual diagrams. Leave missing design steps editable." },
  site_analysis_sheet: { label: "Site analysis sheet", aliases: /\bsite[- ]analysis(?: (?:sheets?|boards?))?\b/gi, family: "sheet",
    protect: "Lead with the site plan and separate documented context, access, zoning and climate layers.",
    evidence: "Use verified orientation and site data. Leave unsupported winds, contours and uses unspecified." },
  material_study_sheet: { label: "Material study sheet", aliases: /\bmaterial(?:s)? (?:study|palette)(?: (?:sheets?|boards?))\b|\bmaterial study\b/gi, family: "sheet",
    protect: "Lead with material and colour swatches and identify the places they apply. Keep source imagery and written labels separate.",
    evidence: "Use confirmed materials and verified descriptions. Omit unsupported manufacturer, performance, cost and sustainability data." },
  competition_sheet: { label: "Competition presentation sheet", aliases: /\bcompetition (?:presentation )?(?:sheets?|boards?|panels?)\b/gi, family: "sheet",
    protect: "Lead with the concept and one primary drawing. Lay out supporting views without changing their geometry.",
    evidence: "Use supplied competition requirements. Omit unsupported performance or sustainability claims." },
  portfolio_sheet: { label: "Architectural portfolio sheet", aliases: /\b(?:architectural )?portfolio (?:sheets?|pages?|boards?|spreads?)\b|\bportfolio\b/gi, family: "sheet",
    protect: "Use an editorial hierarchy for verified title, role, concept, drawings and renders. Preserve drawing proportions.",
    evidence: "Use supplied role, credits, dates and locations. Omit unsupported awards or authorship." },
};

export function classifyDeliverables(instruction: string): Deliverable[] {
  const found: { id: Deliverable; start: number; end: number }[] = [];
  function isInputOrExcluded(start: number, text: string) {
    const preceding = instruction.slice(0, start).split(/[.;,\n]|\bbut\b/i).at(-1) ?? "";
    const following = instruction.slice(start + text.length);
    return /\b(?:avoid|exclude|skip|no|without|do not (?:add|create|render|make)|don't (?:add|create|render|make))(?: [\w-]+){0,4}\s*$/i.test(preceding)
      || /\b(?:from|using|referencing|based on)\s+(?:(?:the|this|my|existing|supplied|original|attached|an?)\s+){0,3}$/i.test(preceding)
      || /^\s*(?:as (?:a |the )?reference|is attached)\b/i.test(following);
  }
  const grouped = [...instruction.matchAll(/\b(?:front|rear|back|left(?:[- ]side)?|right(?:[- ]side)?)(?:\s*(?:,\s*(?:and\s+)?|and\s+)(?:front|rear|back|left(?:[- ]side)?|right(?:[- ]side)?))+\s+elevations?\b/gi)];
  for (const id of DELIVERABLES) {
    for (const match of instruction.matchAll(DELIVERY_PROFILES[id].aliases)) {
      const start = match.index;
      if (grouped.some((group) => start >= group.index && start < group.index + group[0].length)
        || isInputOrExcluded(start, match[0])) continue;
      found.push({ id, start, end: start + match[0].length });
    }
  }
  const elevations: Record<string, Deliverable> = {
    front: "front_elevation", rear: "rear_elevation", back: "rear_elevation", left: "left_side_elevation", right: "right_side_elevation",
  };
  for (const group of grouped) {
    if (isInputOrExcluded(group.index, group[0])) continue;
    for (const word of group[0].matchAll(/\b(?:front|rear|back|left|right)\b/gi)) {
      const start = group.index + word.index;
      found.push({ id: elevations[word[0].toLowerCase()], start, end: start + word[0].length });
    }
  }
  const picked: typeof found = [];
  for (const match of [...found].sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start)) {
    if (!picked.some((entry) => entry.start < match.end && match.start < entry.end)) picked.push(match);
  }
  return [...new Set(picked.sort((a, b) => a.start - b.start).map(({ id }) => id))];
}

export function intendedDeliverables(instruction: string, suggested: Deliverable[] = [], override?: Deliverable) {
  if (override) return [override];
  const explicit = classifyDeliverables(instruction);
  return explicit.length ? explicit : suggested;
}

export function isSheetDeliverable(value: Deliverable): value is SheetDeliverable {
  return SHEET_DELIVERABLES.some((kind) => kind === value);
}

export function deliveryDirections(ids: Deliverable[]) {
  const profiles = ids.map((id) => DELIVERY_PROFILES[id]);
  return [
    ...new Set(profiles.map((profile) => family[profile.family])),
    ...profiles.map(({ label, protect, evidence }) => [label + " —", protect, evidence].join(" ")),
  ];
}

export function allowCinematicDirection(ids: Deliverable[]) {
  return !ids.length || ids.every((id) => DELIVERY_PROFILES[id].family === "picture");
}

export function automaticPlanStyle(instruction: string, deliverables: Deliverable[], imageKind: string): PlanStyle | undefined {
  if (!["floor_plan", "site_plan", "landscape_layout"].includes(imageKind)) return;
  if (!deliverables.some((id) => ["rendered_floor_plan", "rendered_site_plan", "top_view"].includes(id))) return;
  if (/\bwatercolou?r\b/i.test(instruction)) return "watercolour";
  if (/\bearthy\b|\bminimal\b/i.test(instruction)) return "earthy_minimal";
  if (/\bmonochrome\b|\bblack and white\b/i.test(instruction)) return "monochrome";
  if (/\bcompetition\b/i.test(instruction)) return "competition";
  if (/\bpencil\b|\bink\b/i.test(instruction)) return "pencil_ink";
  if (/\bphotorealis[mt]/i.test(instruction)) return "photorealistic";
  if (/\bmaterial[- ]textured\b/i.test(instruction)) return "material_textured";
  if (deliverables.includes("rendered_site_plan")) return "landscape";
  if (deliverables.includes("rendered_floor_plan")) return "material_textured";
}

export function sheetPaperFromInstruction(instruction: string) {
  const size = /\b(A[0-4])\b/i.exec(instruction)?.[1]?.toUpperCase() as "A0" | "A1" | "A2" | "A3" | "A4" | undefined;
  const requested = /\b(portrait|landscape)\b/i.exec(instruction)?.[1]?.toLowerCase();
  return { size, orientation: requested === "portrait" || requested === "landscape" ? requested : undefined } as const;
}

export function unseenGeometryNote(deliverables: Deliverable[], imageKind: string) {
  const profiles = deliverables.map((id) => DELIVERY_PROFILES[id]);
  if (["interior_photo", "exterior_photo", "model_screenshot", "render"].includes(imageKind)
    && profiles.some((profile) => ["elevation", "section", "diagram", "plan"].includes(profile.family))) {
    return "A perspective reference leaves hidden and opposite surfaces unknown. Use a matching drawing or confirmed project geometry before representing those areas.";
  }
  if (["floor_plan", "site_plan"].includes(imageKind)
    && profiles.some((profile) => ["elevation", "section", "picture"].includes(profile.family))) {
    return "A plan establishes horizontal layout. Heights, façades and roof form need confirmation or a matching reference.";
  }
  if (imageKind === "elevation" && deliverables.some((id) => ["rear_elevation", "left_side_elevation", "right_side_elevation"].includes(id))) {
    return "One elevation describes one façade. Confirm which side the reference shows before using it for other elevations.";
  }
  return "";
}
