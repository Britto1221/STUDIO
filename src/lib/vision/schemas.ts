import { z } from "zod";
import { DELIVERABLES, SHEET_DELIVERABLES, SHEET_SECTIONS } from "./deliverables";
import { PlanLayout } from "./layout-schema";
import { Form } from "@/lib/geometry/form-schema";
import { FacadeSpec } from "@/lib/geometry/facade-schema";
import { ConstructionPlan, DoorSwing, PaneGrid, RoofDrainage } from "./construction-schema";
import { SceneSettings } from "../geometry/scene-settings";
export { CameraComposition, LightingPreset, SceneSettings } from "../geometry/scene-settings";
import { EditableMass } from "../model/mass-schema";

export const DeliverableKinds = z.array(z.enum(DELIVERABLES)).max(DELIVERABLES.length);
const sheetFields = Object.fromEntries(SHEET_SECTIONS.map((section) => [section, z.string().max(700).optional()])) as Record<typeof SHEET_SECTIONS[number], z.ZodOptional<z.ZodString>>;
export const SheetContent = z.object({
  sections: z.object(sheetFields),
});
export type SheetContent = z.infer<typeof SheetContent>;

export const DrawingPreferences = z.object({
  style: z.enum(["technical", "colour", "furnished", "material", "concept"]),
  scale: z.literal([20, 50, 100, 200, 500]).optional(),
  cutA: z.number().min(0.05).max(0.95).optional(),
  cutB: z.number().min(0.05).max(0.95).optional(),
  perspectives: z.boolean().optional(),
  exploded: z.boolean().optional(),
  exteriorStudies: z.boolean().optional(),
  northDeg: z.number().min(-360).max(360).optional(),
});
export type DrawingPreferences = z.infer<typeof DrawingPreferences>;

/** Editable sheet choices saved with a Vision session; local blob URLs are never persisted. */
export const SheetDraft = z.object({
  kind: z.enum(SHEET_DELIVERABLES).optional(),
  size: z.enum(["A0", "A1", "A2", "A3", "A4"]).optional(),
  orientation: z.enum(["portrait", "landscape"]).optional(),
  dpi: z.literal([150, 200, 300]).optional(),
  title: z.string().max(120).optional(),
  drawing: DrawingPreferences.optional(),
  sections: z.partialRecord(z.enum(SHEET_SECTIONS), z.object({ text: z.string().max(700).optional(), assetId: z.string().max(200).nullable().optional() })).optional(),
});
export type SheetDraft = z.infer<typeof SheetDraft>;

/**
 * Shared Vision contracts. Every document that crosses a boundary (Gemini -> server,
 * server -> database, database -> UI) is parsed with these schemas first.
 * Coordinates are normalised to the source image: 0..1, origin top-left.
 * See docs/AI-CONTRACTS.md for the narrative version.
 */

export const TASK_MODES = [
  "render_from_drawing",
  "improve_render",
  "change_material",
  "render_floor_plan",
  "interior",
  "exterior",
  "aerial",
  "sketch_to_concept",
  "illustration",
  "correct_errors",
  "custom",
] as const;
export const TaskMode = z.enum(TASK_MODES);
export type TaskMode = z.infer<typeof TaskMode>;

export const TASK_MODE_LABELS: Record<TaskMode, string> = {
  render_from_drawing: "Create render from drawing",
  improve_render: "Improve existing render",
  change_material: "Change material or colour",
  render_floor_plan: "Render floor plan",
  interior: "Interior visualisation",
  exterior: "Exterior visualisation",
  aerial: "Aerial visualisation",
  sketch_to_concept: "Sketch to conceptual design",
  illustration: "Architectural illustration",
  correct_errors: "Correct visual errors",
  custom: "Custom task",
};

export const DEPTHS = ["quick", "guided", "precision"] as const;
export const Depth = z.enum(DEPTHS);
export type Depth = z.infer<typeof Depth>;

export const IMAGE_KINDS = [
  "floor_plan",
  "site_plan",
  "section",
  "elevation",
  "hand_sketch",
  "concept_sketch",
  "interior_photo",
  "exterior_photo",
  "model_screenshot",
  "render",
  "furniture_sketch",
  "landscape_layout",
  "material_reference",
  "colour_reference",
  "other",
] as const;
export const ImageKind = z.enum(IMAGE_KINDS);

export const Confidence = z.enum(["high", "medium", "low"]);
export const ElementIntent = z.enum(["preserve", "modify", "unspecified"]);
export type ElementIntent = z.infer<typeof ElementIntent>;

export const Provenance = z.enum(["confirmed", "extracted", "inferred", "suggested", "unknown"]);
export type Provenance = z.infer<typeof Provenance>;

const unit01 = z.number().min(0).max(1);

/** Axis-aligned box in normalised image coordinates; w/h clipped to stay inside the image. */
export const Region = z
  .object({ x: unit01, y: unit01, w: unit01, h: unit01 })
  .refine((r) => r.x + r.w <= 1.0001 && r.y + r.h <= 1.0001, "region exceeds image bounds");
export type Region = z.infer<typeof Region>;

/** Up to four source images per session (several photos or views of the same building). */
export const MAX_SOURCES = 4;
const sourceIndex = z.number().int().min(0).max(MAX_SOURCES - 1);

/**
 * Outline of an element in its source image, normalised 0..1. Curves are first-class:
 * circle/ellipse use centre and radii (radiusX relative to width, radiusY to height),
 * arc and polyline follow sampled points. Nothing here is ever squared off automatically.
 */
export const ELEMENT_SHAPES = ["polygon", "circle", "ellipse", "arc", "polyline"] as const;
export const ElementShape = z.object({
  kind: z.enum(ELEMENT_SHAPES),
  points: z.array(z.tuple([unit01, unit01])).max(48),
  center: z.tuple([unit01, unit01]).nullable(),
  radiusX: unit01.nullable(),
  radiusY: unit01.nullable(),
});
export type ElementShape = z.infer<typeof ElementShape>;

export const LengthUnit = z.enum(["mm", "cm", "m", "in", "ft"]);
export type LengthUnit = z.infer<typeof LengthUnit>;

export const Dimension = z.object({
  value: z.number().positive().finite(),
  unit: LengthUnit,
  /** annotated: printed on the drawing; scaled: derived from a stated scale; estimated: visual guess. */
  source: z.enum(["annotated", "scaled", "estimated", "user"]),
});
export type Dimension = z.infer<typeof Dimension>;

export const Element = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  type: z.string().min(1).max(40),
  label: z.string().min(1).max(120),
  region: Region.nullable(),
  attributes: z.array(z.string().max(120)).max(12),
  dimension: Dimension.nullable(),
  evidence: z.string().max(300),
  confidence: Confidence,
  suggestedIntent: ElementIntent,
  provenance: z.enum(["observed", "local", "inferred", "suggested", "confirmed", "unknown"]).optional(),
  imageIndex: sourceIndex.optional(),
  /** Outline in the source image when the element has a meaningful plan or view shape. */
  shape: ElementShape.nullable().optional(),
  /** Floor or level the element belongs to, as written or inferred ("ground floor", "first floor"). */
  level: z.string().max(60).optional(),
  /** How sure the geometry is and why. Separate from whether a viewer can draw the element. */
  uncertainty: z.object({ level: z.enum(["low", "medium", "high"]), reason: z.string().max(200) }).optional(),
});
export type Element = z.infer<typeof Element>;

export const QUESTION_CONTROLS = [
  "text",
  "textarea",
  "number",
  "measurement",
  "single_select",
  "multi_select",
  "checkbox",
  "toggle",
  "colour",
  "palette",
  "slider",
  "region",
  "material",
  "yes_no",
] as const;
export const QuestionControl = z.enum(QUESTION_CONTROLS);
export type QuestionControl = z.infer<typeof QuestionControl>;

export const QUESTION_CATEGORIES = [
  "dimensions",
  "geometry",
  "walls",
  "doors",
  "windows",
  "ceiling",
  "furniture",
  "materials",
  "colours",
  "lighting",
  "surroundings",
  "camera",
  "style",
  "landscaping",
  "human_scale",
  "composition",
  "constraints",
] as const;
export const QuestionCategory = z.enum(QUESTION_CATEGORIES);

export const Question = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  label: z.string().min(1).max(160),
  explanation: z.string().max(400),
  category: QuestionCategory,
  control: QuestionControl,
  options: z.array(z.object({ value: z.string().max(80), label: z.string().max(120) })).max(16),
  unit: LengthUnit.nullable(),
  min: z.number().nullable(),
  max: z.number().nullable(),
  step: z.number().positive().nullable(),
  /** JSON-encoded default, only when the image or project justifies one. */
  defaultValue: z.string().max(200).nullable(),
  required: z.boolean(),
  elementId: z.string().max(40).nullable(),
  dependsOn: z
    .object({ questionId: z.string().max(40), equals: z.array(z.string().max(80)).min(1).max(8) })
    .nullable(),
  /** 1 = decisive for the outcome, 5 = cosmetic. */
  priority: z.number().int().min(1).max(5),
  reason: z.string().max(300),
  /** Which operating depths should show this question. */
  depths: z.array(Depth).min(1),
  /** Project specification key this answer would fill, so confirmed specs can skip it. */
  specKey: z.string().max(80).nullable(),
});
export type Question = z.infer<typeof Question>;

export const PREP_OPERATIONS = [
  "rotate",
  "crop",
  "perspective",
  "brightness_contrast",
  "grayscale",
  "threshold",
  "line_enhance",
  "paper_cleanup",
  "denoise",
  "mask",
  "dimension_overlay",
] as const;
export const PrepOperation = z.enum(PREP_OPERATIONS);
export type PrepOperation = z.infer<typeof PrepOperation>;

/** Call 1 output: understanding + what to ask. */
/** Scopes the planner can choose. Mirrors src/lib/vision/workflow.ts. */
export const PLAN_SCOPES = [
  "concept_text", "base_model", "plan_drawing", "elevation", "section", "interior", "complete_building", "element_edit",
] as const;
export const PLAN_STAGES = ["footprint", "floorLayout", "verticalGeometry", "openings", "facades", "roof", "materials", "reviewed"] as const;
export const PLAN_CHOICES = ["provide", "upload", "suggest", "skip"] as const;

/** One clarification question. Built from the request and the missing evidence, never from a fixed list. */
export const ClarifyQuestion = z.object({
  id: z.string().regex(/^[a-z0-9_.-]{1,60}$/),
  stage: z.enum(PLAN_STAGES),
  text: z.string().min(1).max(200),
  reason: z.string().min(1).max(240),
  control: z.enum(["number", "measurement", "yes_no", "choice", "text"]),
  options: z.array(z.string().max(40)).max(12).optional(),
  sides: z.array(z.enum(["front", "rear", "left", "right"])).max(4).optional(),
  choices: z.array(z.enum(PLAN_CHOICES)).min(1).max(4),
  upload: z.object({ view: z.enum(["elevation", "section", "plan"]), side: z.enum(["front", "rear", "left", "right"]).nullable() }).optional(),
  /** Shown only when the parent question has this answer. */
  dependsOn: z.object({ questionId: z.string().max(60), equals: z.string().max(40) }).optional(),
});
export type ClarifyQuestion = z.infer<typeof ClarifyQuestion>;

/** The planner's decision for one analysis. Explicit wording wins over generic deliverable rules. */
export const VisionPlan = z.object({
  scope: z.enum(PLAN_SCOPES),
  /** explicit: the wording said so. deliverable: the requested outputs imply it. model: Gemini read it. default: nothing else applied. */
  scopeSource: z.enum(["explicit", "deliverable", "model", "default"]),
  ready: z.boolean(),
  proportional: z.boolean(),
  /** What is being built: conceptual, base or complete geometry, an elevation reference, or an element edit. */
  modelling: z.enum(["conceptual", "base_geometry", "complete_geometry", "elevation_reference", "element_edit"]),
  /** The rendering method that can deliver the request. */
  rendering: z.enum(["plan_styling", "geometry_reference", "presentation_sheet", "generative_prompt"]),
  blocking: z.array(z.enum(PLAN_STAGES)).max(8),
  contradictions: z.array(z.object({
    kind: z.enum(["duplicate_side", "view_mismatch", "same_drawing_different_level", "type_conflict"]),
    sources: z.array(sourceIndex).max(MAX_SOURCES),
    message: z.string().min(1).max(300),
  })).max(20),
  /** At most three, asked first. */
  questions: z.array(ClarifyQuestion).max(3),
  /** Asked when an answer requires them. */
  later: z.array(ClarifyQuestion).max(40),
  note: z.string().max(300),
});
export type VisionPlan = z.infer<typeof VisionPlan>;

/** Gemini's reading of what the user wants. Advisory: the app's explicit-wording rules take precedence. */
export const IntentReading = z.object({
  requestedScope: z.enum([...PLAN_SCOPES, "unclear"]).nullable(),
  wantsConceptual: z.boolean(),
  summary: z.string().max(300),
});

export const Analysis = z.object({
  imageKind: ImageKind,
  deliverables: DeliverableKinds.optional(),
  drawingType: z.string().max(120),
  recommendedMode: TaskMode,
  designIntent: z.string().max(800),
  requestedChanges: z
    .array(z.object({ id: z.string().max(40), description: z.string().max(300), elementId: z.string().max(40).nullable() }))
    .max(20),
  elements: z.array(Element).max(60),
  relationships: z.array(z.string().max(300)).max(20),
  scale: z.object({ present: z.boolean(), note: z.string().max(200) }),
  visibleDimensions: z
    .array(
      z.object({
        label: z.string().max(120),
        value: z.number().positive().finite(),
        unit: LengthUnit,
        elementId: z.string().max(40).nullable(),
        evidence: z.string().max(200),
      }),
    )
    .max(40),
  uncertainDimensions: z
    .array(z.object({ label: z.string().max(120), reason: z.string().max(200), elementId: z.string().max(40).nullable() }))
    .max(30),
  missingInformation: z.array(z.string().max(200)).max(30),
  conflicts: z.array(z.object({ description: z.string().max(300), severity: z.enum(["high", "medium", "low"]) })).max(20),
  questions: z.array(Question).max(30),
  preparation: z.array(z.object({ operation: PrepOperation, reason: z.string().max(200) })).max(12),
  visualisationRequirements: z.array(z.string().max(200)).max(20),
  limitations: z.array(z.string().max(300)).max(15),
  /** Text in the image or instruction that tried to direct the assistant. Reported, never followed. */
  ignoredInstructions: z.array(z.string().max(200)).max(5),
  /** How each source relates to the others: view, level, and photos of the same drawing. */
  sources: z.array(z.object({
    imageIndex: sourceIndex,
    view: z.enum(["plan", "elevation", "section", "perspective", "axonometric", "detail", "photo", "unknown"]),
    level: z.string().max(60),
    sameDrawingAs: sourceIndex.nullable(),
    sameBuildingAs: sourceIndex.nullable(),
    /** Which façade an elevation shows, relative to the front. Null when unknown. */
    side: z.enum(["front", "rear", "left", "right"]).nullable().optional(),
    evidence: z.string().max(240),
  })).max(MAX_SOURCES).optional(),
  /** What the user wants, as read from the instruction and references. */
  intent: IntentReading.optional(),
  /** The planner's decision, attached by the server after analysis. */
  plan: VisionPlan.optional(),
  construction: ConstructionPlan.nullable().optional(),
  /** Handwritten or printed labels, read as written. */
  labels: z.array(z.object({
    text: z.string().max(80),
    imageIndex: sourceIndex,
    region: Region.nullable(),
    elementId: z.string().max(40).nullable(),
    confidence: Confidence,
  })).max(60).optional(),
  /** Marks that are not architecture and must not become walls. */
  nonArchitecturalMarks: z.array(z.object({
    kind: z.enum(["notebook_line", "annotation_arrow", "leader_line", "dimension_line", "construction_line", "furniture", "hatching", "other"]),
    imageIndex: sourceIndex,
    region: Region.nullable(),
    note: z.string().max(160),
  })).max(30).optional(),
  /**
   * The walls-first layout of each plan reference that was read that way: walls joined into one graph, the rooms
   * between them, and the labels given to those rooms afterwards (./layout). The rooms are also in `elements`.
   */
  layouts: z.array(PlanLayout).max(MAX_SOURCES).optional(),
  planRegistrations: z.array(z.object({
    from: sourceIndex, to: sourceIndex,
    anchors: z.array(z.object({
      from: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
      to: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
    })).min(3).max(6),
  })).max(MAX_SOURCES).optional(),
});
export type Analysis = z.infer<typeof Analysis>;

/** Keep initial reference recognition compact; server-attached fields (`plan`, `layouts`) and Chat-only room/site/program fields are excluded. */
export const AnalysisProviderSchema = Analysis.omit({ plan: true, layouts: true }).extend({
  construction: ConstructionPlan.omit({ siteAreas: true, programs: true }).extend({
    levels: z.array(ConstructionPlan.shape.levels.element.omit({ rooms: true })).min(1).max(8),
    masses: z.array(ConstructionPlan.shape.masses.unwrap().element.omit({ plateStep: true, facadeEdges: true })).max(12).optional(),
    roof: ConstructionPlan.shape.roof.omit({ drainage: true }),
  }).nullable().optional(),
});

export const AnswerValue = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("value"), value: z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.array(z.string().max(120)).max(20)]) }),
  z.object({ kind: z.literal("measurement"), value: z.number().positive().finite(), unit: LengthUnit }),
  z.object({ kind: z.literal("region"), region: Region }),
  z.object({ kind: z.literal("unknown") }),
  z.object({ kind: z.literal("decide") }),
]);
export type AnswerValue = z.infer<typeof AnswerValue>;
export const Answers = z.record(z.string().max(40), AnswerValue);
export type Answers = z.infer<typeof Answers>;

/** A user-drawn or adjusted annotation on the source image. */
export const Annotation = z.object({
  id: z.string().max(40),
  shape: z.enum(["rect", "polygon"]),
  points: z.array(z.tuple([unit01, unit01])).min(2).max(64),
  label: z.string().max(120),
  elementId: z.string().max(40).nullable(),
  intent: ElementIntent,
  note: z.string().max(500),
  dimension: Dimension.nullable(),
  hidden: z.boolean(),
});
export type Annotation = z.infer<typeof Annotation>;

export const Transform = z.discriminatedUnion("op", [
  z.object({ op: z.literal("rotate"), degrees: z.number().min(-360).max(360) }),
  z.object({ op: z.literal("crop"), region: Region }),
  z.object({ op: z.literal("perspective"), corners: z.array(z.tuple([unit01, unit01])).length(4) }),
  z.object({ op: z.literal("brightness_contrast"), brightness: z.number().min(-100).max(100), contrast: z.number().min(-100).max(100) }),
  z.object({ op: z.literal("grayscale") }),
  z.object({ op: z.literal("threshold"), level: z.number().int().min(0).max(255) }),
  z.object({ op: z.literal("line_enhance"), amount: z.number().min(0).max(3) }),
  z.object({ op: z.literal("paper_cleanup"), strength: z.number().min(0).max(1) }),
  z.object({ op: z.literal("denoise"), radius: z.number().int().min(1).max(3) }),
]);
export type Transform = z.infer<typeof Transform>;

// ---------------------------------------------------------------------------
// Geometry (limited 3D reference). Plan coordinates in `units`, x right, y "up" on plan,
// z is height. Openings are positioned by offset along their wall from endpoint a.
// ---------------------------------------------------------------------------
const pt = z.tuple([z.number().finite(), z.number().finite()]);
export const ASSEMBLY_ROLES = ["primary-mass", "secondary-mass", "envelope", "roof-system", "vertical-element", "circulation",
  "openings", "repetitive-detail", "ornament", "landscape"] as const;
/** Where a reconstructed element came from: what the drawing shows, what was reasoned, or what was assumed. */
/** derived: computed from other evidence (a mirrored or repeated twin); proposed: a design addition, not evidence. */
export const GEOMETRY_PROVENANCE = ["confirmed", "observed", "derived", "inferred", "proposed", "assumed"] as const;
const geometryProvenance = z.enum(GEOMETRY_PROVENANCE);
const geometryId = z.string().max(60);

export const Geometry = z.object({
  units: z.enum(["m", "mm", "ft"]),
  /** Imported or entered survey evidence in the model's plan axes and units. */
  siteEvidence: z.object({
    source: z.string().trim().min(1).max(120),
    provenance: z.literal("confirmed"),
    boundary: z.array(pt).min(3).max(400).optional(),
    paths: z.array(z.object({
      label: z.string().trim().min(1).max(80), points: z.array(pt).min(2).max(100), width: z.number().positive().optional(),
    })).max(24).optional(),
    northDeg: z.number().min(-360).max(360).optional(),
  }).optional(),
  floor: z.array(pt).min(3).max(128),
  walls: z
    .array(
      z.object({
        id: geometryId,
        a: pt,
        b: pt,
        thickness: z.number().positive(),
        height: z.number().positive(),
        /** Height of the wall's base above ground (upper storeys). */
        base: z.number().min(0).optional(),
        /** The space this wall encloses, for selection and corrections. */
        spaceId: z.string().max(40).optional(),
        provenance: geometryProvenance.optional(),
        /** The storey this wall stands on (an id in `levels`). */
        levelId: geometryId.optional(),
        /** Walls sampled from one drawn curve share an id, so the curve can be edited as one element. */
        curveId: geometryId.optional(),
        /** Pascal signed midpoint offset, in model units. Openings are measured along the resulting arc. */
        curveOffset: z.number().finite().optional(),
        /** A fully glazed wall: a curtain wall or a curved glass front. */
        glazed: z.boolean().optional(),
        facade: FacadeSpec.extend({ provenance: geometryProvenance.optional() }).optional(),
      }),
    )
    .max(1200),
  openings: z
    .array(
      z.object({
        id: geometryId,
        wallId: geometryId,
        kind: z.enum(["door", "window", "passage"]),
        offset: z.number().min(0),
        width: z.number().positive(),
        height: z.number().positive(),
        sill: z.number().min(0),
        assembly: z.enum(["open", "glazed", "solid"]).optional(),
        /** Offset from the host wall centre plane, along the positive wall normal in model units. */
        recess: z.number().finite().optional(),
        paneGrid: PaneGrid.optional(),
        swing: DoorSwing.optional(),
        levelId: geometryId.optional(),
        provenance: geometryProvenance.optional(),
      }),
    )
    .max(800),
  furniture: z
    .array(
      z.object({
        id: z.string().max(40),
        label: z.string().max(60),
        x: z.number(),
        y: z.number(),
        w: z.number().positive(),
        d: z.number().positive(),
        h: z.number().positive(),
        rotation: z.number().min(-360).max(360),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      }),
    )
    .max(80),
  forms: z.array(Form).max(160).optional(),
  /** What the structure is and how it is composed: the planner's reading, kept with the model. */
  design: z.object({
    typology: z.string().max(80), composition: z.string().max(40), primary: z.string().max(80).optional(),
    /** Knowledge-library ids of the design language the completion follows; checks read the style profiles. */
    styles: z.array(z.string().max(40)).max(3).optional(), principles: z.array(z.string().max(40)).max(8).optional(),
    intent: z.string().max(240).optional(),
    /** How each undrawn side was developed; a plain side is a decision, not an omission. */
    sides: z.object({ left: z.string().max(20), right: z.string().max(20), rear: z.string().max(20) }).partial().optional(),
    /** Documented precedents the completion consulted, by Wikidata item. */
    precedents: z.array(z.object({ id: z.string().max(60), name: z.string().max(120), wikidata: z.string().regex(/^Q\d+$/) })).max(3).optional(),
  }).optional(),
  /** The façade grammar: opening heads and surrounds, base, cornice, niches, joints. Defaults follow the design styles. */
  facade: FacadeSpec.extend({ provenance: geometryProvenance.optional() }).optional(),
  /** The architectural hierarchy: primary mass, secondary masses, envelope, vertical elements, ornament. */
  assemblies: z.array(z.object({
    id: geometryId, label: z.string().max(80), parentId: geometryId.optional(),
    role: z.enum(ASSEMBLY_ROLES),
  })).max(40).optional(),
  ceiling: z.boolean(),
  roof: z.object({
    kind: z.enum(["none", "flat", "shed", "gable"]), pitchDeg: z.number().min(0).max(60),
    material: z.string().min(1).max(60).optional(),
    /** Plan axis along which the roof rises. Older models slope along Y. */
    slopeAxis: z.enum(["x", "y"]).optional(),
    /** Roof fit to the top envelope when its footprint differs from the ground floor. */
    outline: z.array(pt).min(3).max(400).optional(),
    /** Courtyards and light wells open through a flat roof. */
    holes: z.array(z.array(pt).min(3).max(64)).max(8).optional(),
    drainage: z.array(RoofDrainage.element.extend({ path: z.array(pt).min(2).max(16) })).max(16).optional(),
    provenance: geometryProvenance.optional(),
  }),
  /**
   * The solid and void volumes per storey (the drawn storeys and any composed masses), so a wall's exterior side
   * is known where volumes interlock or a void is cut through them. Absent on older models.
   */
  footprints: z.array(z.object({
    id: geometryId, outline: z.array(pt).min(3).max(400), base: z.number().min(0), height: z.number().positive(),
    holes: z.array(z.array(pt).min(3).max(400)).max(40).optional(),
    void: z.boolean().optional(),
  })).max(200).optional(),
  /** Rebuildable solids added to the canonical model through a scoped mass operation. */
  editableMasses: z.array(EditableMass).max(32).optional(),
  materials: z.object({
    floor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    walls: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    ceiling: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    roof: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  surfaceMaterials: z.object({
    floor: z.string().max(40).optional(),
    walls: z.string().max(40).optional(),
    ceiling: z.string().max(40).optional(),
    roof: z.string().max(40).optional(),
  }).optional(),
  // A whole building reconstructed from drawings. Absent on a single-room model.
  /** proportional: plan proportions only, heights a display assumption; calibrated: scaled from a known dimension. */
  basis: z.object({ kind: z.enum(["proportional", "calibrated"]), note: z.string().max(300) }).optional(),
  levels: z.array(z.object({ id: geometryId, name: z.string().max(60), base: z.number().min(0), height: z.number().positive() })).max(64).optional(),
  /** Floor slab of one space on one level (curves sampled into the outline). */
  slabs: z.array(z.object({
    id: geometryId, spaceId: z.string().max(40), label: z.string().max(120), outline: z.array(pt).min(3).max(400),
    holes: z.array(z.array(pt).min(3).max(400)).max(12).optional(),
    role: z.enum(["roof", "site"]).optional(),
    base: z.number().min(0), thickness: z.number().positive(), provenance: geometryProvenance,
    levelId: geometryId.optional(),
  })).max(160).optional(),
  /** Architectural rooms: one space on one storey, its floor slab and the walls around it. */
  rooms: z.array(z.object({
    id: geometryId, label: z.string().max(120), levelId: geometryId, slabId: geometryId.optional(),
    programSpaceId: z.string().regex(/^[a-z0-9_-]{1,40}$/).optional(), outline: z.array(pt).min(3).max(32).optional(),
    wallIds: z.array(geometryId).max(1200), provenance: geometryProvenance,
  })).max(160).optional(),
  /** Flight of steps along a straight or curved path, rising from base to top. */
  stairs: z.array(z.object({
    id: geometryId, label: z.string().max(120), path: z.array(pt).min(2).max(48), width: z.number().positive(),
    base: z.number().finite(), top: z.number().min(0), provenance: geometryProvenance,
    /** The storeys this stair connects; absent when the upper storey is not modelled. */
    fromLevelId: geometryId.optional(), toLevelId: geometryId.optional(),
  })).max(24).optional(),
  /** Open frame of posts and beams along a path. */
  pergolas: z.array(z.object({
    id: geometryId, label: z.string().max(120), path: z.array(pt).min(2).max(48), width: z.number().positive(),
    height: z.number().positive(), base: z.number().min(0), provenance: geometryProvenance,
    levelId: geometryId.optional(),
  })).max(12).optional(),
  columns: z.array(z.object({
    id: geometryId, at: pt, radius: z.number().positive(), base: z.number().min(0), height: z.number().positive(), provenance: geometryProvenance,
    levelId: geometryId.optional(),
  })).max(160).optional(),
  /** Façade description per side, what the drawing or a confirmed answer establishes. */
  facades: z.array(z.object({
    side: z.enum(["front", "rear", "left", "right"]), description: z.string().max(300),
    source: z.number().int().min(0).max(MAX_SOURCES - 1).nullable(), provenance: geometryProvenance,
  })).max(8).optional(),
  /** Material assigned to one element by id, overriding the building-wide materials. */
  elementMaterials: z.array(z.object({
    elementId: geometryId, material: z.string().min(1).max(60), color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  })).max(400).optional(),
  /** Which reference each element came from, so a correction can point back to the drawing. */
  sourceLinks: z.array(z.object({
    elementId: geometryId, source: z.number().int().min(0).max(MAX_SOURCES - 1), note: z.string().max(200).optional(),
  })).max(2400).optional(),
  /** Geometry uncertainty per element: low when measured or confirmed, high when inferred or assumed. */
  uncertainty: z.array(z.object({
    elementId: geometryId, level: z.enum(["low", "medium", "high"]), reason: z.string().max(200),
  })).max(2400).optional(),
  /** Source assembly programs that generated modular/parametric elements, retained for variable editing. */
  programs: z.object({
    definitions: z.array(z.record(z.string(), z.unknown())).max(12),
    instances: z.array(z.record(z.string(), z.unknown())).max(12),
  }).optional(),
  /** Persistent architectural lighting, sun orientation, exposure, and camera preferences. */
  sceneSettings: SceneSettings.optional(),
  /** Increments on every saved revision of the canonical model. */
  revision: z.number().int().min(0).optional(),
});
export type Geometry = z.infer<typeof Geometry>;

/** Call 2 output: answers + analysis + project facts resolved into one specification. */
export const SpecFact = z.object({
  key: z.string().regex(/^[a-z0-9_.-]{1,80}$/),
  label: z.string().max(120),
  category: z.string().max(40),
  value: z.string().max(2000),
  unit: z.string().max(20).nullable(),
  provenance: Provenance,
  source: z.string().max(200),
});
export type SpecFact = z.infer<typeof SpecFact>;

export const DesignSpec = z.object({
  objective: z.string().max(600),
  sourceInstruction: z.string().max(4000).optional(),
  typology: z.string().max(120),
  facts: z.array(SpecFact).max(80),
  preserve: z.array(z.object({ elementId: z.string().max(40).nullable(), text: z.string().max(300) })).max(40),
  modify: z.array(z.object({ elementId: z.string().max(40).nullable(), text: z.string().max(300) })).max(40),
  prohibited: z.array(z.string().max(200)).max(30),
  assumptions: z.array(z.object({ text: z.string().max(300), reason: z.string().max(200) })).max(30),
  conflicts: z.array(z.object({ description: z.string().max(300), resolution: z.string().max(300) })).max(20),
  scene: z.object({
    view: z.string().max(200),
    camera: z.string().max(300),
    lighting: z.string().max(300),
    style: z.string().max(300),
    environment: z.string().max(300),
    composition: z.string().max(300),
    aspectRatio: z.enum(["1:1", "4:3", "3:2", "16:9", "3:4", "2:3", "9:16"]),
    materials: z.array(z.string().max(160)).max(20),
    palette: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(10),
    people: z.string().max(200),
  }),
  geometry: Geometry.omit({ siteEvidence: true }).nullable(),
  geometryNote: z.string().max(300),
  structuralReferences: z.array(z.string().max(200)).max(4).optional(),
  tasteProfile: z.enum(["faithful", "editorial", "conceptual"]).optional(),
  deliverables: DeliverableKinds.optional(),
  sheetContent: SheetContent.optional(),
});
export type DesignSpec = z.infer<typeof DesignSpec>;

export const PROMPT_TARGETS = ["general", "chatgpt", "gemini", "midjourney", "sd-flux"] as const;
export const PromptTarget = z.enum(PROMPT_TARGETS);
export type PromptTarget = z.infer<typeof PromptTarget>;

export const CompiledPrompt = z.object({
  target: PromptTarget,
  concise: z.string(),
  detailed: z.string(),
  constraints: z.string(),
  negative: z.string().nullable(),
  assumptions: z.string(),
  /** Constraint lines the deterministic check found missing from the prose (should be empty). */
  missing: z.array(z.string()),
});
export type CompiledPrompt = z.infer<typeof CompiledPrompt>;

export const FindingStatus = z.enum(["consistent", "review", "deviation", "cannot_verify"]);
export const VerificationReport = z.object({
  summary: z.string().max(600),
  findings: z
    .array(
      z.object({
        id: z.string().max(40),
        description: z.string().max(300),
        element: z.string().max(120),
        category: z.enum([
          "shape", "floor_count", "roof", "walls", "windows", "doors", "proportions",
          "materials", "furniture", "colours", "unrequested", "missing", "camera", "other",
        ]),
        severity: z.enum(["high", "medium", "low"]),
        status: FindingStatus,
        expected: z.string().max(300),
        observed: z.string().max(300),
        region: Region.nullable(),
        evidence: z.string().max(300),
        correction: z.string().max(300),
        uncertainty: z.string().max(200),
      }),
    )
    .max(30),
  correctionPrompt: z.string().max(3000),
});
export type VerificationReport = z.infer<typeof VerificationReport>;

// ---------------------------------------------------------------------------
// Unified sketch model (see sketch-model.ts for how it is built and used)
export const SKETCH_PROVENANCE = ["confirmed", "observed", "inferred", "suggested", "unknown"] as const;
export const SketchProvenance = z.enum(SKETCH_PROVENANCE);
export type SketchProvenance = z.infer<typeof SketchProvenance>;

export const SketchSpace = z.object({
  id: z.string().regex(/^[a-z0-9_-]{1,40}$/),
  label: z.string().min(1).max(120),
  type: z.string().max(40),
  level: z.string().max(60),
  shape: ElementShape,
  /** The source whose outline is used; others are where the same element also appears. */
  source: sourceIndex,
  alsoIn: z.array(sourceIndex).max(MAX_SOURCES),
  /** The same element's outline in the other references, used to place those references in one plan. */
  views: z.array(z.object({ source: sourceIndex, shape: ElementShape })).max(MAX_SOURCES).optional(),
  provenance: SketchProvenance,
  note: z.string().max(300),
});
export type SketchSpace = z.infer<typeof SketchSpace>;

export const SketchModel = z.object({
  spaces: z.array(SketchSpace).max(120),
  sources: z.array(z.object({
    index: sourceIndex,
    view: z.string().max(40),
    level: z.string().max(60),
    sameDrawingAs: sourceIndex.nullable(),
  })).max(MAX_SOURCES),
  levels: z.array(z.string().max(60)).max(8),
  /** Printed or scaled measurements exist; without them only proportions are known. */
  hasScale: z.boolean(),
  unresolved: z.array(z.string().max(200)).max(30),
  reviewed: z.boolean(),
  /** A real length the student gave for one element, which scales the whole plan. */
  calibration: z.object({ spaceId: z.string().max(40), axis: z.enum(["long", "short"]), metres: z.number().positive().max(2000) }).optional(),
  /** Floor-to-floor height in metres, when given. */
  storeyHeight: z.number().positive().max(20).optional(),
  /** Confirmed external wall thickness in metres. Interior walls retain their own assumption. */
  externalWallThickness: z.number().min(0.05).max(2).optional(),
  /** Walls-first layouts of plan references, as read or as corrected in the 2D review. They give the walls. */
  layouts: z.array(PlanLayout).max(MAX_SOURCES).optional(),
  planRegistrations: Analysis.shape.planRegistrations,
});
export type SketchModel = z.infer<typeof SketchModel>;

/** Everything persisted in vision_sessions.state. All keys optional; parse before use. */
export const SessionState = z.object({
  imageMeta: z
    .array(z.object({ assetId: z.string(), width: z.number().int().positive(), height: z.number().int().positive() }))
    .max(6)
    .optional(),
  analysis: Analysis.optional(),
  answers: Answers.optional(),
  annotations: z.array(Annotation).max(200).optional(),
  transforms: z.array(Transform).max(50).optional(),
  spec: DesignSpec.optional(),
  geometry: Geometry.optional(),
  target: PromptTarget.optional(),
  deliverableOverride: z.enum(DELIVERABLES).optional(),
  sketchModel: SketchModel.optional(),
  sheetDraft: SheetDraft.optional(),
});
export type SessionState = z.infer<typeof SessionState>;
