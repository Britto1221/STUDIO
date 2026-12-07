import type { DesignSpec, DrawingPreferences, Geometry, SpecFact } from "@/lib/vision/schemas";
import type { SHEET_SECTIONS, SheetDeliverable } from "@/lib/vision/deliverables";

export const sheetSizes = {
  A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420], A4: [210, 297],
} as const;

export type SheetSize = keyof typeof sheetSizes;
export type SheetOrientation = "portrait" | "landscape";
export const SKETCH_VIEWS = {
  "human-eye": "Exterior perspective", isometric: "Isometric", front: "Front elevation",
  roof: "Roof plan", plan: "Ground floor plan", section: "Longitudinal section",
} as const;
export type SketchView = keyof typeof SKETCH_VIEWS;
export const drawingStyles = {
  technical: "Technical monochrome",
  colour: "Coloured architectural",
  furnished: "Furnished presentation",
  material: "Material-rendered plans",
  concept: "Conceptual line drawings",
} as const satisfies Record<DrawingPreferences["style"], string>;

/** Apply the brief's existing deliverable choices. Drawing generation itself runs locally. */
export function drawingPreferences(deliverables: DesignSpec["deliverables"] = []): DrawingPreferences {
  const style = deliverables.includes("rendered_floor_plan") ? "material" : deliverables.includes("material_study_sheet") ? "colour" :
    deliverables.includes("concept_sketch") ? "concept" : "technical";
  return { style, perspectives: deliverables.includes("sectional_perspective"), exploded: deliverables.includes("exploded_axonometric") };
}

export function sheetDimensions(size: SheetSize, orientation: SheetOrientation) {
  const [short, long] = sheetSizes[size];
  return orientation === "portrait" ? { width: short, height: long } : { width: long, height: short };
}

export const sheetSections = {
  concept: { label: "Concept statement", facts: /\b(concept|narrative)\b/ },
  keywords: { label: "Keywords", facts: /\bkeywords?\b/ },
  problem: { label: "Problem statement", facts: /\bproblem\b/ },
  objectives: { label: "Design objectives", facts: /\b(objectives?|goals?)\b/ },
  form_evolution: { label: "Form evolution", facts: /\b(form evolution|massing sequence)\b/, image: true },
  climate: { label: "Climate response", facts: /\b(climate|sun path|prevailing wind|rainfall)\b/, image: true },
  zoning: { label: "Zoning", facts: /\b(zoning|setback|land use)\b/, image: true },
  spatial_intent: { label: "Spatial intent", facts: /\b(spatial intent|spatial programme|spatial program|circulation|adjacency)\b/ },
  site_context: { label: "Site context", facts: /\b(site context|site location|site access|site condition|site orientation|landscap(?:e|ing)|topography|location)\b/, image: true },
  plans: { label: "Architectural plans", facts: /\b(floor plan|site plan)\b/, image: true },
  sections_elevations: { label: "Sections and elevations", facts: /\b(section|elevation)\b/, image: true },
  exterior: { label: "Exterior visualisation", image: true },
  interior: { label: "Interior visualisation", image: true },
  materials: { label: "Material palette", facts: /\b(materials?|finishes?|cladding)\b/, image: true },
  colours: { label: "Colour palette", facts: /\b(colou?rs?|palette)\b/ },
  annotations: { label: "Technical annotations", facts: /\b(dimensions?|scale|floor (?:height|count)|storeys?|structur(?:e|al)|roofs?|openings?|walls?|doors?|windows?|columns?|beams?|technical)\b/ },
} satisfies Record<SheetSectionId, { label: string; image?: true; facts?: RegExp }>;

export type SheetSectionId = typeof SHEET_SECTIONS[number];
type SheetRecipe = { label: string; sections: readonly SheetSectionId[]; main: SheetSectionId };

export const sheetRecipes = {
  concept_sheet: {
    label: "Concept sheet", main: "form_evolution",
    sections: ["concept", "form_evolution", "keywords", "problem", "objectives", "climate", "spatial_intent", "exterior", "colours"],
  },
  site_analysis_sheet: {
    label: "Site analysis sheet", main: "site_context",
    sections: ["site_context", "climate", "zoning", "plans", "spatial_intent", "objectives", "annotations"],
  },
  competition_sheet: {
    label: "Competition sheet", main: "exterior",
    sections: ["exterior", "concept", "plans", "sections_elevations", "interior", "spatial_intent", "site_context", "materials", "annotations"],
  },
  material_study_sheet: {
    label: "Material study sheet", main: "materials",
    sections: ["materials", "colours", "concept", "interior", "exterior", "annotations"],
  },
  portfolio_sheet: {
    label: "Portfolio sheet", main: "exterior",
    sections: ["exterior", "concept", "plans", "sections_elevations", "interior", "spatial_intent", "materials", "annotations"],
  },
} as const satisfies Record<SheetKind, SheetRecipe>;

export type SheetKind = SheetDeliverable;
export const sheetSectionIds = Object.keys(sheetSections) as SheetSectionId[];
export const sheetTitleLimit = 120;
export const sheetTextLimit = 700;

export function automaticSheetKind(geometry?: Geometry | null, facts: readonly SpecFact[] = []): SheetKind {
  if (geometry) return "competition_sheet";
  const confirmed = facts.filter(({ provenance }) => provenance === "confirmed");
  return confirmed.some(({ key, label }) => sheetSections.site_context.facts.test(`${key.replace(/[._-]/g, " ")} ${label}`.toLowerCase()))
    ? "site_analysis_sheet" : "concept_sheet";
}

/** Model-labelled design intent, display colours and material assignments, not certified project specifications. */
export function modelSheetContent(model?: Geometry | null): Partial<Record<SheetSectionId, string>> {
  if (!model) return {};
  const colours = [...new Set(Object.values(model.materials).map((colour) => colour.toLowerCase()))];
  const names = [...new Set((model.elementMaterials ?? []).map(({ material }) => material))];
  const spaces = [...new Set((model.rooms ?? []).map(({ label }) => label.trim()).filter(Boolean))];
  const levels = model.levels?.length ?? 0;
  const openings = model.openings.reduce((count, opening) => {
    count[opening.kind] = (count[opening.kind] ?? 0) + 1;
    return count;
  }, {} as Record<string, number>);
  const annotations = [
    levels ? `${levels} modelled level${levels === 1 ? "" : "s"}` : "",
    `${model.walls.length} walls`,
    spaces.length ? `${spaces.length} named space${spaces.length === 1 ? "" : "s"}` : "",
    ...Object.entries(openings).map(([kind, count]) => `${count} ${kind}${count === 1 ? "" : "s"}`),
    model.stairs?.length ? `${model.stairs.length} stair${model.stairs.length === 1 ? "" : "s"}` : "",
    model.basis?.note ? `Scale basis: ${model.basis.note}` : "",
  ].filter(Boolean).join(" · ");
  return {
    ...(model.design?.intent?.trim() ? { concept: `Model design intent (proposed): ${model.design.intent.trim()}` }
      : model.design?.typology?.trim() ? { concept: `Model concept (proposed): ${model.design.typology.trim()}${model.design.composition.trim() ? ` · ${model.design.composition.trim()} composition` : ""}` } : {}),
    ...(spaces.length ? { spatial_intent: `Modelled spaces: ${spaces.join(" · ")}`.slice(0, sheetTextLimit) } : {}),
    ...(annotations ? { annotations: `Model-derived: ${annotations}`.slice(0, sheetTextLimit) } : {}),
    ...(colours.length ? { colours: `Model display colours: ${colours.join(" · ")}` } : {}),
    ...(names.length ? { materials: `Model material assignments: ${names.join(", ")}`.slice(0, sheetTextLimit) } : {}),
  };
}

/** Preserve confirmed values verbatim when no organised draft is available. */
export function sheetDraft(spec?: DesignSpec | null, projectFacts: readonly SpecFact[] = []) {
  const confirmed = new Map<string, SpecFact>();
  for (const fact of [...projectFacts, ...(spec?.facts ?? [])]) {
    if (fact.provenance === "confirmed" && fact.value.trim() && !confirmed.has(fact.key)) confirmed.set(fact.key, fact);
  }

  const sections: Partial<Record<SheetSectionId, string>> = {};
  for (const id of sheetSectionIds) {
    const suggestion = spec?.sheetContent?.sections[id]?.trim();
    if (suggestion) {
      sections[id] = suggestion;
      continue;
    }
    const section = sheetSections[id];
    if (!("facts" in section)) continue;
    const matches = [...confirmed.values()].filter((fact) => section.facts.test(
      `${fact.key} ${fact.label} ${fact.category}`.toLowerCase().replace(/[._-]/g, " "),
    ));
    const lines: string[] = [];
    for (const fact of matches) {
      const line = [fact.label, fact.value].filter(Boolean).join(" — ") + (fact.unit ? ` ${fact.unit}` : "");
      if ([...lines, line].join("\n").length <= sheetTextLimit) lines.push(line);
    }
    if (lines.length) sections[id] = lines.join("\n");
  }
  return sections;
}
