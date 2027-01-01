import type { FunctionDeclaration } from "@/lib/claude/tool-loop";
import { z } from "zod";
import polygon, { type MultiPolygon } from "polygon-clipping";
import { canonicalJson, toGeminiSchema } from "@/lib/gemini/policy";
import { inspectModel } from "@/lib/architecture/inspect";
import { exteriorGuidance } from "@/lib/architecture/exterior-guidance";
import { AAT_ATTRIBUTION, aatFor, retrieveContextualKnowledge } from "@/lib/architecture/knowledge";
import { retrieveReferenceIntelligence } from "@/lib/architecture/reference-index";
import { describePrecedents, precedentsForText } from "@/lib/architecture/precedents";
import { describeMonuments, retrieveMonuments } from "@/lib/architecture/monuments";
import { buildTajDome } from "@/lib/architecture/taj-dome";
import { canonicalTajAssembly } from "@/lib/architecture/taj-dome-canonical";
import { canonicalTajMinaret } from "@/lib/architecture/taj-minaret-canonical";
import { canonicalRakurakuHandrail, rakurakuHandrailParameters } from "@/lib/architecture/rakuraku-handrail";
import { canonicalRakurakuWindow, rakurakuWindowParameters } from "@/lib/architecture/rakuraku-window";
import { canonicalRakurakuRoof, rakurakuRoofParameters } from "@/lib/architecture/rakuraku-roof";
import { canonicalRakurakuParapet, rakurakuParapetParameters } from "@/lib/architecture/rakuraku-parapet";
import { interiorStation, isReferenceView, referenceViews, type ReferenceView } from "@/lib/geometry/camera-views";
import { renderModelViews, renderModelViewsAsync, type RenderedModelView } from "@/lib/geometry/software-render";
import { modelSketchSvg } from "@/features/vision/sheets/vector-sketch";
import { SKETCH_VIEWS } from "@/features/vision/sheets/model";
import { ComponentWire, componentExtent, seatingCapacity } from "@/lib/geometry/component-schema";
import { STUDIO_ASSETS } from "@/lib/geometry/studio-asset-catalog";
import { pointInPolygon, validateGeometry } from "@/lib/geometry/validate";
import { overlayFor, verifyAgainstReference } from "@/lib/geometry/verify";
import { applyOperations, changedTargets, ModelOperation, normaliseOperation, normaliseWireInput, selectionScope, WireOperation } from "@/lib/model/operations";
import { MATERIAL_NAMES, type MaterialName } from "@/lib/model/materials";
import { compiledMassRecipes, compileConstruction, compileProgramsToForms } from "./construction";
import { inspectReferenceCoverage } from "./reference-coverage";
import { compiledMassCandidates, editCompiledMass } from "./compiled-mass-edit";
import { massFingerprint } from "../model/mass-schema";
import { ConstructionPlan, MAX_CONSTRUCTION_LEVELS, Programs, ReferenceConstructionPlan } from "./construction-schema";
import { appendBatch, batches, DrawingProgress, reconcile, stageSummary, StartDrawing, type Phase } from "./reference-stages";
import { Geometry, type Analysis, type SketchModel, type SpecFact } from "./schemas";
import { ReferenceViewId, SceneSettingsInput } from "@/lib/geometry/scene-settings";
import { evaluateSpatialFulfillment, SpatialProgram, validateSpatialProgram } from "./spatial-program";

/** Shared mutable tool-execution state for one bounded architectural reasoning session. */
export type ArchitecturalToolContext = {
  sourceCount: number;
  /** A new model whose scope is faithful reconstruction of the attached architectural image. */
  referenceBuild?: boolean;
  stagedReference?: boolean;
  drawing?: DrawingProgress;
  drawingConflicts?: string[];
  /** Only a failed, uncommitted reference proposal may be patched this turn. */
  rejectedFlight?: { plan: ConstructionPlan; index: number };
  facts?: SpecFact[];
  reference?: SketchModel;
  aspect?: number;
  analysis?: Analysis;
  spatialProgram?: SpatialProgram;
  plan?: ConstructionPlan;
  model?: Geometry;
  /** Immutable snapshot of the program actually compiled into the current model. */
  compiledPlan?: ConstructionPlan;
  /** Validated source of an existing saved model. */
  savedPlan?: ConstructionPlan;
  revisedSavedPlan?: ConstructionPlan;
  /** Validated reusable assembly definitions discovered across prior saved models in the project/workspace. */
  savedDefinitions?: NonNullable<ConstructionPlan["programs"]>["definitions"];
  pendingDefinitions?: NonNullable<ConstructionPlan["programs"]>["definitions"];
  compiledSpatialProgram?: SpatialProgram;
  needsAssemblyTools?: boolean;
  requestedSourceTools?: string[];
  requestedCapability?: keyof typeof capabilityTools;
  requestedEditKind?: ModelOperation["kind"];
  discoveredEdits?: ModelOperation["kind"][];
  stage?: ArchitecturalStage;
  conceptOptions?: z.infer<typeof conceptOptionsSchema>;
  conceptPreviews?: { name: string; rationale: string; geometry: Geometry }[];
  requestedConceptIndex?: number;
  conceptSelection?: { index: number; name: string; rationale: string; baseline: ConstructionPlan };
  vectorDrawing?: { title: string; url: string; geometry: Geometry };
  presentation?: { title: string; geometry: Geometry };
  editsSinceCompilation?: ModelOperation[];
  appliedOperations?: ModelOperation[];
  /** Server-only confirmation flag. Never populate from model output. */
  allowConfirmedOverride?: boolean;
  signal?: AbortSignal;
  renderCache?: WeakMap<Geometry, Map<string, RenderedModelView>>;
};

export type ToolCallResult =
  | { ok: true; data: Record<string, unknown>; _images?: { name: string; mimeType: "image/png"; data: string }[] }
  | { ok: false; error: string };

const turnInspections = new WeakMap<ArchitecturalToolContext, {
  model: Geometry; reference?: SketchModel; aspect?: number; spatialProgram?: SpatialProgram; report: ReturnType<typeof inspectModel>;
}>();

export function inspectToolModel(ctx: ArchitecturalToolContext, model: Geometry, spatialProgram = ctx.compiledSpatialProgram ?? ctx.spatialProgram) {
  const { reference, aspect } = ctx;
  const cached = turnInspections.get(ctx);
  if (cached?.model === model && cached.reference === reference && cached.aspect === aspect && cached.spatialProgram === spatialProgram) return cached.report;
  const report = inspectModel(model, { reference, aspect, spatialProgram });
  turnInspections.set(ctx, { model, reference, aspect, spatialProgram, report });
  return report;
}

const conceptPatch = ConstructionPlan.pick({ strategy: true, design: true, levels: true, masses: true,
  roof: true, stairs: true, siteAreas: true }).partial();
const conceptOptionsSchema = z.array(z.object({ name: z.string().trim().min(1).max(60), rationale: z.string().trim().min(1).max(240),
  changes: conceptPatch })).min(2).max(3);
export const DraftImageReferences = z.array(z.object({ id: z.string().max(100), name: z.string().max(200), mime: z.string().max(80) })).max(4);

export const ArchitecturalDraft = z.object({
  drawing: DrawingProgress.optional(),
  drawingConflicts: DrawingProgress.shape.conflicts.optional(),
  spatialProgram: SpatialProgram.optional(),
  plan: ConstructionPlan.optional(),
  definitions: Programs.shape.definitions.optional(),
  conceptOptions: conceptOptionsSchema.optional(),
  imageReferences: DraftImageReferences.optional(),
  discoveredEdits: z.array(z.string()).max(12).optional(),
  workflow: z.object({ completed: z.array(z.string()).max(14), next: z.string(), unresolved: z.array(z.string()).max(60) }).optional(),
});

type ArchitecturalStage = "planning" | "exterior" | "components" | "landscape" | "correction" | "drawing" | "materials";
const stageEdits = {
  planning: ["compose_room", "add_stair", "add_room", "compose_double_height_space"],
  exterior: [
    "add_mass",
    "edit_mass",
    "develop_entrance",
    "develop_facade_zone",
    "compose_architectural_assembly",
    "add_connecting_bridge",
    "set_roof",
    "add_entry_canopy",
    "add_screen_bays",
    "add_form",
    "transform_form",
    "array_form",
    "boolean_form",
  ],
  components: ["compose_architectural_assembly", "add_concept", "add_program", "add_form", "set_component", "transform_form", "array_form", "boolean_form"],
  landscape: ["compose_architectural_assembly", "add_site_area", "plant_site_area", "add_concept", "add_form", "array_form", "transform_form"],
  correction: [
    "compose_room",
    "add_stair",
    "develop_facade_zone",
    "develop_entrance",
    "compose_architectural_assembly",
    "set_opening",
    "set_form_parameter",
    "transform_form",
    "array_form",
    "boolean_form",
  ],
  drawing: [],
  materials: ["set_element_material", "set_surface_material"],
} satisfies Record<ArchitecturalStage, ModelOperation["kind"][]>;

export function architecturalStage(message: string, hasMissingSpaces: boolean): ArchitecturalStage {
  if (/\b(?:inspect|correct|fix|repair)\b/i.test(message)) return "correction";
  if (/\b(?:material|finish|recolour|recolor|repaint|cladding)\b/i.test(message) &&
    !/\b(?:build|design|add|extend|reconstruct|geometry)\b/i.test(message)) return "materials";
  if (/\b(?:landscape|planting|site plan)\b/i.test(message)) return "landscape";
  if (/\b(?:component|assembly|furniture|furnish)\b/i.test(message)) return "components";
  if (/\b(?:roof|fa[cç]ade|massing|exterior|entrance|shading)\b/i.test(message)) return "exterior";
  if (/\b(?:drawings?|render|presentation|sketch|export)\b/i.test(message)) return "drawing";
  return hasMissingSpaces ? "planning" : "exterior";
}

type AnyToolSpec = {
  name: string;
  description: string;
  schema: z.ZodTypeAny;
  declarationSchema?: z.ZodTypeAny;
  run: (args: unknown, ctx: ArchitecturalToolContext) => Record<string, unknown> | ToolCallResult;
};

function defineTool<TArgs>(spec: {
  name: string;
  description: string;
  schema: z.ZodType<TArgs>;
  declarationSchema?: z.ZodTypeAny;
  run: (args: TArgs, ctx: ArchitecturalToolContext) => Record<string, unknown> | ToolCallResult;
}): AnyToolSpec {
  return spec as AnyToolSpec;
}

const emptySchema = z.object({});
const capabilityTools = {
  assembly: ["stage_construction_assemblies", "create_reusable_assembly"],
  envelope: ["stage_construction_envelope"],
  "model-edit": ["apply_targeted_correction", "apply_architectural_operation"],
  "reference-review": ["compare_model_against_reference"],
  concepts: ["explore_architectural_concepts"],
  drawing: ["generate_architectural_sketch", "export_architectural_presentation"],
} as const;
const stagedAssemblies = ConstructionPlan.pick({ components: true, concepts: true, forms: true, programs: true });
const stagedEnvelope = ConstructionPlan.pick({ roof: true, design: true, masses: true, siteAreas: true, pergolas: true,
  alternatives: true, surfaceMaterials: true, sceneSettings: true }).partial();
const editSelection = z.array(z.string().min(1).max(60)).max(12).optional();

function occupiedStoreys(model: Geometry) {
  const plates = new Map<number, MultiPolygon>();
  for (const { role, base, outline, holes } of model.slabs ?? []) {
    if (role) continue;
    const datum = Math.round(base * 1e6);
    const rings = [outline, ...(holes ?? [])];
    plates.set(datum, polygon.union(plates.get(datum) ?? [], rings));
  }
  return plates;
}

function preservesReferenceGeometry(before: Geometry, after: Geometry) {
  const protectedIds = new Set(before.sourceLinks?.map(({ elementId }) => elementId));
  return JSON.stringify(before.sourceLinks ?? []) === JSON.stringify(after.sourceLinks ?? []) &&
    !changedTargets(before, after).some((id) => protectedIds.has(id) || id === "siteEvidence");
}
function editSchema(kind: ModelOperation["kind"]) {
  const option = ModelOperation.options.find(({ shape }) => shape.kind.value === kind);
  if (!option) return undefined;
  const schema: z.ZodObject = option;
  return ("acknowledge" in schema.shape ? schema.omit({ acknowledge: true }) : schema).extend({ kind: z.enum([kind]) });
}

const canonicalEditSchemas = new Map(ModelOperation.options.map(({ shape }) => [shape.kind.value, editSchema(shape.kind.value)!]));
export const isCanonicalEdit = (kind: string): kind is ModelOperation["kind"] => canonicalEditSchemas.has(kind as ModelOperation["kind"]);
function routedEdits(ctx: ArchitecturalToolContext) {
  return [...new Set([...(ctx.stage ? stageEdits[ctx.stage] : []), ...(ctx.discoveredEdits ?? []).slice(-4),
    ...(ctx.requestedEditKind ? [ctx.requestedEditKind] : [])])];
}

function stagePlanFields(ctx: ArchitecturalToolContext, patch: Partial<ConstructionPlan>): ToolCallResult {
  if (!ctx.plan || ctx.model) return { ok: false, error: "Stage an editable construction plan before adding these fields." };
  if (ctx.conceptOptions) return { ok: false, error: "Select a saved concept before refining the building." };
  const next = ConstructionPlan.safeParse({ ...ctx.plan, ...patch });
  if (!next.success) return { ok: false, error: next.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`).join(" | ") };
  ctx.plan = next.data;
  return { ok: true, data: { staged: Object.keys(patch), title: ctx.plan.title } };
}

function applyArchitecturalEdits(ctx: ArchitecturalToolContext, operations: ModelOperation[], selection?: string[]): ToolCallResult {
  if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
  let model = ctx.model;
  const missingMasses = operations.flatMap((op) => op.kind === "edit_mass" && !model.editableMasses?.some(({ id }) => id === op.massId) ? [op.massId] : []);
  if (missingMasses.length && ctx.savedPlan) {
    const sources = Math.max(0, ...ctx.savedPlan.references.map(({ source }) => source + 1));
    const original = compileConstruction(ctx.savedPlan, sources, ctx.facts, ctx.spatialProgram).geometry;
    const recoverable = original?.editableMasses?.filter((mass) => missingMasses.includes(mass.id) &&
      mass.units === model.units && massFingerprint(model, new Set(mass.memberIds)) === mass.fingerprint) ?? [];
    if (recoverable.length) model = { ...model, editableMasses: [...(model.editableMasses ?? []), ...recoverable] };
  }
  const ops = operations.map((op): ModelOperation => {
    if (op.kind !== "add_program" || !op.definitionKey || ctx.model?.programs?.definitions.some(({ key }) => key === op.definitionKey)) return op;
    const definition = [...(ctx.pendingDefinitions ?? []), ...(ctx.plan?.programs?.definitions ?? []), ...(ctx.savedDefinitions ?? [])]
      .find(({ key }) => key === op.definitionKey);
    return definition ? { ...op, definition } : op;
  });
  const operation = ops[0];
  const source = ctx.compiledPlan ?? ctx.revisedSavedPlan ?? ctx.savedPlan;
  const coupled = ops.length === 1 && operation?.kind === "edit_mass" && source && !model.editableMasses?.some(({ id }) => id === operation.massId) &&
    (!selection?.length || (selection.length === 1 && selection[0] === operation.massId)) ?
    editCompiledMass(model, source, operation, ctx.facts, ctx.compiledSpatialProgram ?? ctx.spatialProgram) : undefined;
  if (coupled && !coupled.ok) return coupled;
  const applied = coupled ? { ok: true as const, model: coupled.model,
    applied: [{ index: 0, kind: "edit_mass", summary: coupled.summary, targets: coupled.targets }] } :
    applyOperations(model, ops, { selection, provenance: "proposed" });
  if (!applied.ok) return { ok: false, error: applied.refusals.map(({ message }) => message).join(" | ") };
  const before = inspectToolModel(ctx, ctx.model);
  const after = inspectToolModel(ctx, applied.model);
  const regressed = before.spatial?.spaces.filter(({ id, missing }) => missing.length === 0 &&
    after.spatial?.spaces.some((space) => space.id === id && space.missing.length)) ?? [];
  if (regressed.length) return { ok: false, error: `This correction would undo fulfilled requirements for ${regressed.slice(0, 4).map(({ name }) => name).join(", ")}. Keep their geometry and connections intact.` };
  ctx.model = applied.model;
  if (coupled) {
    if (ctx.compiledPlan) ctx.compiledPlan = coupled.source;
    else ctx.revisedSavedPlan = coupled.source;
  }
  recordAppliedOperations(ctx, ops);
  return { ok: true, data: { applied: applied.applied, beforeCounts: before.counts, ...inspectionFeedback(after),
    referenceCoverage: inspectReferenceCoverage(ctx.compiledPlan ?? ctx.revisedSavedPlan ?? ctx.savedPlan, applied.model) } };
}

function inspectionFeedback(report: ReturnType<typeof inspectModel>) {
  return {
    dimensions: report.dimensions,
    inspectionOk: report.ok,
    technicalDefectCount: report.technicalDefectCount,
    designQuality: report.designQuality,
    ...(report.spatial ? { spatialOk: report.spatial.ok,
      incompleteSpaces: report.spatial.spaces.filter(({ missing }) => missing.length).slice(0, 8).map(({ id, missing }) => ({ id, missing: missing.slice(0, 3) })) } : {}),
    counts: report.counts,
    designNotes: report.findings.filter(({ severity, category }) => severity === "note" &&
      (category === "spatial-proportion" || category === "missing-detail" || category === "roof-relationship"))
      .slice(0, 4).map(({ category, message, elementIds }) => ({ category, message, elementIds })),
    findings: report.findings.filter(({ severity }) => severity !== "note").slice(0, 6).map(({ category, severity, message, elementIds, basis }) =>
      ({ category, severity, message, elementIds, basis })),
  };
}

function withPendingDefinitions(plan: ConstructionPlan, pending: ArchitecturalToolContext["pendingDefinitions"]) {
  if (!pending?.length) return ConstructionPlan.safeParse(plan);
  return ConstructionPlan.safeParse({ ...plan, programs: {
    definitions: [...(plan.programs?.definitions ?? []).filter((definition) => !pending.some((item) => item.key === definition.key)), ...pending],
    instances: plan.programs?.instances ?? [],
  } });
}

function recordAppliedOperations(ctx: ArchitecturalToolContext, ops: ModelOperation[]) {
  const cloned = structuredClone(ops);
  ctx.appliedOperations = [...(ctx.appliedOperations ?? []), ...cloned];
  if (ctx.compiledPlan) ctx.editsSinceCompilation = [...(ctx.editsSinceCompilation ?? []), ...cloned];
}

function placeSourceAssembly(ctx: ArchitecturalToolContext, source: ReturnType<typeof canonicalTajAssembly>): ToolCallResult {
  if (!ctx.model) return { ok: false, error: "Construct a model before placing a source assembly." };
  const old = ctx.model;
  const candidate = { ...old, assemblies: [...(old.assemblies ?? []), ...source.assemblies], elementMaterials: [...(old.elementMaterials ?? []), ...source.materials] };
  const parsed = Geometry.safeParse(candidate);
  if (!parsed.success) return { ok: false, error: "The source assembly exceeds model limits." };
  const operations: ModelOperation[] = source.forms.map((form) => ({ kind: "add_form", form }));
  const result = applyOperations(parsed.data, operations, { provenance: "proposed" });
  if (!result.ok) return { ok: false, error: result.refusals.map((item) => item.message).join(" | ") };
  const sourceIds = new Set(source.forms.map(({ id }) => id));
  ctx.model = { ...result.model, forms: result.model.forms?.map((form) => sourceIds.has(form.id) ? { ...form, provenance: "derived" as const } : form) };
  const validMaterial = (name: string): MaterialName => (MATERIAL_NAMES as readonly string[]).includes(name) ? name as MaterialName : "plaster";
  const lineageOps: ModelOperation[] = [
    ...source.assemblies.map((assembly): ModelOperation => ({ kind: "add_assembly", ...assembly })),
    ...operations,
    ...source.materials.map((item): ModelOperation => ({
      kind: "set_element_material", elementId: item.elementId, material: validMaterial(item.material), color: item.color,
    })),
  ];
  recordAppliedOperations(ctx, lineageOps);
  const first = source.forms[0];
  return { ok: true, data: { source: first?.kind === "mesh" ? first.sourceProgram : undefined, assemblies: source.assemblies.length, forms: source.forms.length } };
}

const tajMinaretParameters = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,38}$/), height: z.number().positive().max(1000), center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]), base: z.number().min(0).max(100000), rotation: z.number().min(-360).max(360) });

const COMPONENT_CATEGORIES = [
  "all", "structure", "facade", "roof", "opening", "circulation", "interior", "furniture", "equipment", "historical", "landscape",
] as const;

type ComponentCatalogEntry = {
  type: string;
  category: Exclude<(typeof COMPONENT_CATEGORIES)[number], "all">;
  summary: string;
  fields: (keyof typeof ComponentWire.shape)[];
};

const COMPONENT_CATALOG: ComponentCatalogEntry[] = [
  { type: "colonnade", category: "structure", summary: "Linear or radial column row with classical/lotus orders, optional entablature and pediment.", fields: ["type", "length", "count", "radius", "height", "shape", "entablature", "ring", "fluted", "depth", "pediment"] },
  { type: "buttress", category: "structure", summary: "Stepped masonry pier or flying buttress against a wall.", fields: ["type", "height", "width", "depth", "count", "span"] },
  { type: "truss", category: "structure", summary: "Long-span truss, spatial roof frame, or planar diagrid panel. Panel length and height follow the host façade.", fields: ["type", "length", "span", "height", "depth", "count", "shape"] },
  { type: "canopy", category: "roof", summary: "Cantilevered or column-supported architectural entrance canopy/shelter with underside ribs.", fields: ["type", "width", "depth", "height", "thickness", "slopeDeg", "columns", "count"] },
  { type: "arcade", category: "facade", summary: "Multi-bay arched gallery or colonnade opening.", fields: ["type", "length", "count", "depth", "height", "springing", "pierWidth", "arch", "columns"] },
  { type: "screen", category: "facade", summary: "Perforated jaali, mashrabiya, balustrade or Gothic tracery screen.", fields: ["type", "width", "height", "depth", "shape", "cell", "arch"] },
  { type: "moulding", category: "facade", summary: "Mitred cornice, chhajja eave, dentil or crenellated parapet along a plan outline.", fields: ["type", "outline", "shape", "size"] },
  { type: "louver", category: "facade", summary: "Vertical, horizontal or eggcrate brise-soleil shading fin array with perimeter frame.", fields: ["type", "width", "height", "depth", "count", "tiltDeg", "shape"] },
  { type: "balcony", category: "facade", summary: "Projecting balcony slab with solid parapet, post rail or glazed balustrade.", fields: ["type", "width", "depth", "height", "thickness", "shape"] },
  { type: "gateway", category: "opening", summary: "Framed arched portal, pishtaq or blind iwan recess with receding archivolts.", fields: ["type", "width", "height", "depth", "span", "springing", "arch", "blind", "layers", "framed"] },
  { type: "dome", category: "roof", summary: "Hemispherical, pointed, onion, elliptical or faceted dome with optional ribs and finial.", fields: ["type", "radius", "rise", "shape", "thickness", "count", "finial", "half"] },
  { type: "drum", category: "roof", summary: "Cylindrical or polygonal tambour supporting a dome, optionally pierced by arched openings.", fields: ["type", "radius", "height", "sides", "count", "openingWidth", "openingHeight", "arch", "thickness"] },
  { type: "vault", category: "roof", summary: "Barrel, pointed, groin, ribbed or cloister vault spanning a bay.", fields: ["type", "length", "span", "thickness", "shape"] },
  { type: "skylight", category: "roof", summary: "Glazed roof lantern or monitor skylight (gable, pyramid, barrel, monitor) with curb and mullions.", fields: ["type", "width", "length", "height", "count", "shape"] },
  { type: "staircase", category: "circulation", summary: "Articulated straight, L-shaped, U-shaped or spiral staircase with treads, stringer and guardrails.", fields: ["type", "width", "height", "length", "shape", "railing"] },
  { type: "ramp", category: "circulation", summary: "Accessible sloped ramp with edge curbs, posts and handrails.", fields: ["type", "width", "height", "length", "railing"] },
  { type: "seating", category: "interior", summary: "Tiered straight or radial spectator seating block with aisles and articulated chairs.", fields: ["type", "width", "rows", "rowSpacing", "stepHeight", "seatSpacing", "seatWidth", "seatDepth", "seatHeight", "thickness", "aisleWidth", "ring", "sweep"] },
  { type: "furniture", category: "furniture", summary: "Dimensioned desks, tables, seating, shelving, beds, display cases, cabinetry and sanitary fittings.", fields: ["type", "shape", "width", "depth", "height", "count"] },
  { type: "fixture", category: "equipment", summary: "Interior architectural fixtures & equipment (screen, lectern, acoustic-baffle, pendant-light, kiosk, check-in-island, sanitary-pod).", fields: ["type", "shape", "width", "depth", "height", "count"] },
  { type: "tower", category: "historical", summary: "Tapered shaft with bands, corbelled balconies, lantern and cap (minaret, campanile, obelisk).", fields: ["type", "radius", "topRadius", "height", "sides", "balconies", "bands", "shape", "capHeight", "finial"] },
  { type: "spire", category: "historical", summary: "Cone, pyramid, needle, finial or crocketed spire.", fields: ["type", "radius", "height", "shape", "sides"] },
  { type: "plinth", category: "landscape", summary: "Stepped rectangular, circular or octagonal podium/chabutra base.", fields: ["type", "width", "depth", "count", "stepHeight", "inset", "shape"] },
  { type: "landscape", category: "landscape", summary: "Site & courtyard landscape elements (tree, planter, water-basin, stepped-terrace, bollard-row, paved-plaza).", fields: ["type", "shape", "width", "depth", "height", "radius", "count"] },
];

const requiredComponentFields: Partial<Record<string, readonly (keyof typeof ComponentWire.shape)[]>> = {
  gateway: ["width", "height", "depth", "span", "springing"], arcade: ["length", "height", "depth", "count", "springing", "pierWidth"],
  dome: ["radius"], drum: ["radius", "height"], tower: ["radius", "height"], vault: ["length", "span"],
  colonnade: ["count", "radius", "height"], spire: ["radius", "height"], moulding: ["outline", "size"],
  screen: ["width", "height", "cell"], buttress: ["width", "height", "depth"], plinth: ["width", "stepHeight"],
};

function schemaForFields(type: string, fields: (keyof typeof ComponentWire.shape)[]) {
  const shape = Object.fromEntries(fields.filter((f) => f in ComponentWire.shape).map((f) => [f, ComponentWire.shape[f]]));
  const schema = toGeminiSchema(z.object({ ...shape, type: z.enum([type]) }));
  return { ...schema, required: ["type", ...(requiredComponentFields[type] ?? [])] };
}

function confirmedHeight(ctx: ArchitecturalToolContext) {
  const height = ctx.facts?.find(f => f.key === "building.uniform_storey_height" && f.provenance === "confirmed" && f.unit === "m");
  return height ? Number(height.value) : undefined;
}

// Validate the current prefix without requiring features belonging to future levels.
function saveDrawing(ctx: ArchitecturalToolContext, plan: ConstructionPlan, state: DrawingProgress): ToolCallResult {
  const pendingLevels = state.remaining.includes("storeys");
  const facts = ctx.facts?.filter(f => !pendingLevels || !/^building[._]floor_count$/.test(f.key) || Number(f.value) <= plan.levels.length);
  const check = compileConstruction({ ...plan, referenceFeatures: plan.referenceFeatures?.filter(f =>
    !pendingLevels || f.level === undefined || f.level < plan.levels.length) }, ctx.sourceCount, facts);
  if (!check.geometry) return { ok: false, error: check.issues.slice(0, 3).join(" | ").slice(0, 700) };
  ctx.plan = plan;
  ctx.drawing = state;
  return { ok: true, data: stageSummary(state, plan) };
}

function appendDrawing(phase: Phase, args: unknown, ctx: ArchitecturalToolContext): ToolCallResult {
  const state = ctx.drawing;
  if (!ctx.referenceBuild || !state || !ctx.plan || ctx.model || state.remaining[0] !== phase)
    return { ok: false, error: "Complete the preceding drawing stage first." };
  const batch = batches[phase].parse(args);
  if (batch.sequence !== state.next) return { ok: false, error: "Out-of-order or duplicate batch. Expected sequence " + state.next };
  const remaining = batch.more ? state.remaining : state.remaining.slice(1);
  let candidate: ConstructionPlan;
  try {
    if (state.uniformHeight !== undefined && confirmedHeight(ctx) !== undefined && confirmedHeight(ctx) !== state.uniformHeight)
      return { ok: false, error: "The requested height conflicts with the saved drawing datum. Resolve the confirmed height before continuing." };
    candidate = appendBatch(ctx.plan, phase, batch, state.uniformHeight ?? confirmedHeight(ctx));
  } catch (error) {
    return { ok: false, error: phase + ": " + (error instanceof z.ZodError ? validationFields(error) : String(error)).slice(0, 500) };
  }
  if (remaining.length) {
    if (state.next >= 24) return { ok: false, error: "Drawing batch limit reached." };
    return saveDrawing(ctx, candidate, { ...state, next: state.next + 1, remaining });
  }
  // The compiler stages even rejected plans. Isolate it until it returns a validated model.
  const trial = { ...ctx, drawing: undefined };
  const result = executeArchitecturalTool("build_reference_model", { plan: candidate }, trial);
  if (!result.ok) return { ok: false, error: "Retry only " + phase + " sequence " + state.next + ". " + result.error.slice(0, 1100) };
  Object.assign(ctx, trial, { drawingConflicts: state.conflicts });
  return result;
}

const TOOLS: AnyToolSpec[] = [
  defineTool({
    name: "start_reference_drawing",
    description: "Stage the shell in metres. Record every source, feature inventory and keyed readings. Supply the first plate, roof and finishes. Use storeys for copies, facades for openings, details for assemblies, circulation for stairs. Declare only required phases.",
    schema: StartDrawing,
    run: ({ plan, phases, readings }, ctx) => {
      if (!ctx.referenceBuild || ctx.model || ctx.drawing || ctx.plan || !ctx.sourceCount || ctx.conceptOptions)
        return { ok: false, error: "A drawing shell requires new source images and an empty workspace." };
      if (new Set(phases).size !== phases.length || phases.indexOf("storeys") > 0 ||
          (phases.includes("circulation") && phases.at(-1) !== "circulation"))
        return { ok: false, error: "Use each phase once, storeys first and circulation last when included." };
      if (plan.references.length !== ctx.sourceCount || readings.some(r => !plan.references.some(ref => ref.source === r.source)))
        return { ok: false, error: "Index every attached image exactly once and tie readings to those indices." };
      const parsed = ConstructionPlan.safeParse({ ...plan, referenceIntent: "reconstruction",
        levels: plan.levels.map(l => ({ ...l, height: confirmedHeight(ctx) ?? l.height })) });
      if (!parsed.success) return { ok: false, error: validationFields(parsed.error) };
      return saveDrawing(ctx, parsed.data, { next: 1, remaining: phases, readings, conflicts: reconcile(readings), uniformHeight: confirmedHeight(ctx) });
    },
  }),
  ...(Object.keys(batches) as Phase[]).map(phase => ({
    name: "append_reference_" + phase, schema: batches[phase],
    description: "Append " + phase + " to accepted drawing. Match sequence exactly. Indices start at zero. Set more for another batch. Last phase compiles automatically. Trees use components with type landscape and shape tree.",
    run: (args: unknown, ctx: ArchitecturalToolContext) => appendDrawing(phase, args, ctx),
  })),
  defineTool({
    name: "export_architectural_presentation",
    description: "Prepare a landscape A3 vector PDF presentation from the active model, with exterior perspective, façade and materials, plans, elevations and sections. Chat attaches the document when it is ready.",
    schema: z.object({ title: z.string().trim().min(1).max(120).optional() }),
    run: ({ title }, ctx) => {
      if (!ctx.model) return { ok: false, error: "Compile a model before exporting a presentation." };
      if (ctx.presentation) return { ok: false, error: "A presentation is already requested for this turn." };
      ctx.presentation = { title: title ?? ctx.compiledPlan?.title ?? ctx.savedPlan?.title ?? "Studio architectural presentation", geometry: ctx.model };
      return { ok: true, data: { status: "queued", format: "vector PDF", size: "A3 landscape" } };
    },
  }),
  defineTool({
    name: "discover_architectural_capabilities",
    description: "Discover architectural tool families for the current stage. Request one family to expose its applicable tools. Supply an edit kind to expose its exact canonical operation.",
    schema: z.object({ family: z.enum(["assembly", "envelope", "model-edit", "reference-review", "concepts", "drawing"]).optional(), editKind: z.string().max(60).optional() }),
    run: ({ family, editKind }, ctx) => {
      const operation = editKind && ModelOperation.options.find(({ shape }) => shape.kind.value === editKind);
      if (editKind && !operation) return { ok: false, error: `Unknown edit kind ${editKind}. Request model-edit without an edit kind for the list.` };
      if (family) ctx.requestedCapability = family;
      if (operation) {
        ctx.requestedEditKind = operation.shape.kind.value;
        ctx.discoveredEdits = [...(ctx.discoveredEdits ?? []).filter((kind) => kind !== ctx.requestedEditKind), ctx.requestedEditKind].slice(-4);
      }
      return { ok: true, data: {
        families: capabilityTools,
        stage: ctx.model ? "canonical model" : ctx.plan ? "staged construction" : "brief and spatial program",
        ...(family === "model-edit" && !operation ? { editKinds: ModelOperation.options.map(({ shape }) => shape.kind.value) } : {}),
        ...(operation ? { canonicalParameters: toGeminiSchema(editSchema(operation.shape.kind.value)!), invoke: "apply_architectural_operation" } : {}),
      } };
    },
  }),
  defineTool({
    name: "generate_architectural_sketch",
    description: "Generate a downloadable SVG using canonical model lines for a perspective, isometric, elevation, roof plan, floor plan or section. Orthographic views accept a print scale.",
    schema: z.object({ view: z.enum(Object.keys(SKETCH_VIEWS) as [keyof typeof SKETCH_VIEWS, ...(keyof typeof SKETCH_VIEWS)[]]),
      scale: z.number().int().min(20).max(2000).optional(), style: z.enum(["technical", "expressive"]).optional() }),
    run: ({ view, scale, style }, ctx) => {
      if (!ctx.model) return { ok: false, error: "Compile a model before preparing an architectural sketch." };
      if (ctx.vectorDrawing) return { ok: false, error: "One vector drawing per Chat turn. Request additional views in the Drawing Studio or another turn." };
      const title = SKETCH_VIEWS[view];
      try {
        const full = modelSketchSvg(ctx.model, title, view, scale, undefined, style ? style === "expressive" : undefined);
        const compact = full.length > 500_000;
        const svg = compact ? modelSketchSvg(ctx.model, title, view, scale, undefined, false, true) : full;
        if (svg.length > 500_000) return { ok: false, error: "The drawing exceeds the Chat attachment limit. Use the Drawing Studio export for this model." };
        ctx.vectorDrawing = { title, url: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, geometry: ctx.model };
        return { ok: true, data: { title, format: "SVG", view, ...(compact ? { detail: "Compact technical linework" } : {}) } };
      } catch {
        return { ok: false, error: "This view could not be projected. Try another view or open the Drawing Studio." };
      }
    },
  }),
  defineTool({
    name: "explore_architectural_concepts",
    description: "Compile two or three alternative massing strategies against a shared staged building. Supply only the construction fields that differ. Each option must produce distinct occupied geometry. The user reviews the options before selection.",
    schema: z.object({ options: conceptOptionsSchema }),
    run: ({ options }, ctx) => {
      if (!ctx.plan || ctx.model) return { ok: false, error: "Stage a construction plan before exploring massing alternatives." };
      const baseline = ctx.plan.references.length ? compileConstruction(ctx.plan, ctx.sourceCount, ctx.facts, ctx.spatialProgram).geometry : undefined;
      if (ctx.plan.references.length && !baseline) return { ok: false, error: "Validate the reference-backed baseline before generating alternatives." };
      const previews: NonNullable<ArchitecturalToolContext["conceptPreviews"]> = [];
      const signatures: Map<number, MultiPolygon>[] = [];
      for (const { name, rationale, changes } of options) {
        const candidate = ConstructionPlan.safeParse({ ...ctx.plan, ...changes });
        if (!candidate.success) return { ok: false, error: `${name}: ${candidate.error.issues[0]?.message}` };
        const result = compileConstruction(candidate.data, ctx.sourceCount, ctx.facts, ctx.spatialProgram);
        if (!result.geometry) return { ok: false, error: `${name}: ${result.issues.join(" | ")}` };
        if (baseline && !preservesReferenceGeometry(baseline, result.geometry)) return { ok: false, error: `${name} changes observed geometry or its source links. Develop the unobserved volumes instead.` };
        if (result.geometry.walls.length > 160 || (result.geometry.forms?.length ?? 0) > 40) return { ok: false, error: `${name} is too detailed for a massing preview. Simplify it before comparison.` };
        const signature = occupiedStoreys(result.geometry);
        const duplicate = signatures.some((other) => other.size === signature.size && [...signature].every(([base, shape]) => {
          const existing = other.get(base);
          return existing && polygon.xor(shape, existing).length === 0;
        }));
        if (duplicate) return { ok: false, error: `${name} repeats another option's occupied floor plates. Develop a different massing strategy.` };
        signatures.push(signature);
        previews.push({ name, rationale, geometry: result.geometry });
      }
      ctx.conceptOptions = options;
      ctx.conceptPreviews = previews;
      return { ok: true, data: { options: previews.map(({ name, rationale }, i) => ({ choice: i + 1, name, rationale })) } };
    },
  }),
  defineTool({
    name: "stage_construction_assemblies",
    description: "Set only the supplied fields for components, named concepts, DSL forms or reusable programs on a staged building. Supplied fields replace their existing values. Omitted fields are retained.",
    schema: stagedAssemblies,
    run: (args, ctx) => stagePlanFields(ctx, args),
  }),
  defineTool({
    name: "stage_construction_envelope",
    description: "Refine supplied roof, design, masses, outdoor areas, pergolas, alternatives, surface finishes or presentation settings before compilation. Supplied fields replace their existing values. Omitted fields are retained.",
    schema: stagedEnvelope,
    run: (args, ctx) => stagePlanFields(ctx, args),
  }),
  defineTool({
    name: "list_available_components",
    description: "Discover component families and source builders. Choose a category for exact parameters. Set needsCustomDefinition when you need the custom assembly authoring tool.",
    schema: z.object({ category: z.enum(COMPONENT_CATEGORIES).optional(), includeParameters: z.boolean().optional(), needsCustomDefinition: z.boolean().optional() }),
    run: (args, ctx) => {
      const cat = args.category ?? "all";
      if (args.needsCustomDefinition) ctx.needsAssemblyTools = true;
      const includeParameters = args.includeParameters ?? cat !== "all";
      const components = COMPONENT_CATALOG.filter((item) => cat === "all" || item.category === cat).map((item) => ({
        type: item.type,
        category: item.category,
        summary: item.summary,
        ...(includeParameters ? { parameters: schemaForFields(item.type, item.fields) } : { fields: item.fields }),
      }));
      const sourceBuilders = [
        { id: "rakuraku-handrail", category: "circulation", tool: "place_rakuraku_handrail", parameters: toGeminiSchema(rakurakuHandrailParameters) },
        { id: "rakuraku-window", category: "opening", tool: "place_rakuraku_window", parameters: toGeminiSchema(rakurakuWindowParameters) },
        { id: "rakuraku-folded-roof", category: "roof", tool: "place_rakuraku_folded_roof", parameters: toGeminiSchema(rakurakuRoofParameters) },
        { id: "rakuraku-parapet", category: "facade", tool: "place_rakuraku_parapet", parameters: toGeminiSchema(rakurakuParapetParameters) },
        { id: "taj-mahal-dome", category: "historical", tool: "place_taj_dome_assembly", parameters: toGeminiSchema(z.object({ id: z.string(), radius: z.number(), center: z.tuple([z.number(), z.number()]), base: z.number() })) },
        { id: "taj-mahal-minaret", category: "historical", tool: "place_taj_minaret_assembly", parameters: toGeminiSchema(tajMinaretParameters) },
      ].filter((item) => cat === "all" || item.category === cat)
        .map(({ parameters, ...item }) => includeParameters ? { ...item, parameters } : item);
      if (cat !== "all") ctx.requestedSourceTools = [...new Set([...(ctx.requestedSourceTools ?? []), ...sourceBuilders.map(({ tool }) => tool)])];
      const customAssembliesMap = new Map<string, NonNullable<ConstructionPlan["programs"]>["definitions"][number]>();
      for (const d of [
        ...(ctx.savedDefinitions ?? []),
        ...(ctx.savedPlan?.programs?.definitions ?? []),
        ...(ctx.plan?.programs?.definitions ?? []),
        ...(ctx.pendingDefinitions ?? []),
      ]) {
        customAssembliesMap.set(d.key, d);
      }
      const customAssemblies = [...customAssembliesMap.values()].map((d) => ({
        key: d.key, label: d.label, role: d.role, variables: d.variables ?? [],
      }));
      return {
        ok: true,
        data: {
          category: cat,
          components,
          sourceBuilders,
          customAssemblies,
          ...(cat === "all" || cat === "furniture" || cat === "landscape" ? { visualAssets: Object.values(STUDIO_ASSETS).filter(({ type }) => cat === "all" || cat === type) } : {}),
          ...(cat === "all" || cat === "opening" ? { nativeOpenings: {
            operation: "add_opening", types: ["door", "window", "passage"], host: "wallId", placement: "Offset along the wall from its start, with width, height and sill."
          } } : {}),
          dslNote: "If no built-in component fits, define a custom parametric assembly via create_reusable_assembly (sweep/loft/revolve/extrude with pathArray/surfaceArray/linear/radial and math expr bindings).",
        },
      };
    },
  }),
  defineTool({
    name: "inspect_reference",
    description: "Inspect the analysed architectural references, extracted spaces, confirmed dimensions, and unresolved ambiguities.",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.analysis && !ctx.reference) {
        return { ok: false, error: "No reference analysis or sketch model is attached to this session." };
      }
      const spaces = ctx.reference?.spaces ?? [];
      const counts = {
        confirmed: spaces.filter((s) => s.provenance === "confirmed").length,
        observed: spaces.filter((s) => s.provenance === "observed").length,
        inferred: spaces.filter((s) => s.provenance === "inferred").length,
      };
      return {
        ok: true,
        data: {
          sourceCount: ctx.sourceCount,
          hasScale: ctx.reference?.hasScale ?? Boolean(ctx.analysis?.visibleDimensions.length),
          levels: ctx.reference?.levels ?? [],
          spaceCount: spaces.length,
          provenanceCounts: counts,
          spaces: spaces.slice(0, 24).map((s) => ({ id: s.id, label: s.label, type: s.type, level: s.level, provenance: s.provenance })),
          unresolved: ctx.reference?.unresolved ?? [],
          visibleDimensions: ctx.analysis?.visibleDimensions ?? [],
          facts: (ctx.facts ?? []).slice(0, 24),
        },
      };
    },
  }),
  defineTool({
    name: "retrieve_architectural_knowledge",
    description: "Retrieve curated architectural terminology, conceptual planning guidance and executable construction recipes. Check local standards and engineering requirements separately.",
    schema: z.object({
      query: z.string().min(1).max(400),
      include: z.array(z.string().max(40)).max(8).optional(),
      limit: z.number().int().min(1).max(16).optional(),
      selectedElementIds: z.array(z.string().max(60)).max(8).optional(),
      stage: z.enum(["brief", "planning", "construction", "review"]).optional(),
      missing: z.array(z.string().max(80)).max(8).optional(),
    }),
    run: (args, ctx) => {
      const selected = new Set(args.selectedElementIds ?? []);
      const findings = args.stage === "review" && ctx.model
        ? inspectModel(ctx.model, { spatialProgram: ctx.compiledSpatialProgram ?? ctx.spatialProgram }).findings.slice(0, 8).map(({ message }) => message) : [];
      const { concepts, builders, digest, bytes } = retrieveContextualKnowledge({
        query: args.query, include: args.include, missing: args.missing,
        typology: ctx.spatialProgram?.typology ?? ctx.plan?.strategy?.typology,
        styles: ctx.plan?.design?.styles,
        requirements: (ctx.facts ?? []).filter((fact) => fact.provenance === "confirmed").slice(0, 8).map((fact) => `${fact.label} ${fact.value}`),
        selectedForms: (ctx.model?.forms ?? []).filter((form) => selected.has(form.id)),
        findings, limit: args.limit ?? 8, maxChars: 2400,
      });
      const ref = retrieveReferenceIntelligence(args.query, { limit: 2, maxChars: 1400 });
      const monuments = retrieveMonuments(args.query);
      const payload = {
          sourceAssemblies: [
            ...(monuments.some(({ id }) => id === "taj-mahal") && /\bminarets?\b/i.test(args.query)
              ? [{ id: "taj-mahal-minaret", tool: "place_taj_minaret_assembly", parameters: toGeminiSchema(tajMinaretParameters), provenance: "Pinned Monuments of India Taj Mahal minaret builder" }] : []),
            ...[
              { id: "rakuraku-handrail", tool: "place_rakuraku_handrail", schema: rakurakuHandrailParameters, terms: /\b(?:handrails?|guardrails?|railings?|balustrades?)\b/i },
              { id: "rakuraku-window", tool: "place_rakuraku_window", schema: rakurakuWindowParameters, terms: /\b(?:windows?|glazing|sashes?)\b/i },
              { id: "rakuraku-folded-roof", tool: "place_rakuraku_folded_roof", schema: rakurakuRoofParameters, terms: /\b(?:folded|corrugated|ribbed)\s+(?:(?:metal|steel)\s+)?roof(?:ing)?\b/i },
              { id: "rakuraku-parapet", tool: "place_rakuraku_parapet", schema: rakurakuParapetParameters, terms: /\b(?:parapets?|copings?)\b/i },
            ].filter(({ terms }) => terms.test([args.query, ...(args.missing ?? [])].join(" "))).map(({ id, tool, schema }) => ({
              id, tool, parameters: toGeminiSchema(schema), provenance: "Pinned rakuraku-IFC member builder (MIT)",
            })),
          ],
          builders: builders.map((item) => {
            const fields = [...new Set([...(item.parameters ?? []), ...(item.geometry?.kind === "component" ? Object.keys(item.geometry.preset) : [])])]
              .filter((key): key is keyof typeof ComponentWire.shape => key in ComponentWire.shape);
            const shape = Object.fromEntries(fields.map((key) => [key, ComponentWire.shape[key]]));
            const schema = item.geometry?.kind === "recipe" ? z.object({ size: z.number().positive().optional(), rotation: z.number().optional() }) : z.object(shape);
            return { id: item.id, kind: item.geometry?.kind, type: item.geometry?.kind === "component" ? item.geometry.type : undefined,
              parameters: toGeminiSchema(schema) };
          }),
          count: concepts.length,
          designDirections: concepts.flatMap(({ id, profile }) => profile ? [{
            id,
            guidance: { massing: profile.forms, spatialOrganisation: profile.plan, proportions: profile.proportions,
              structure: profile.structure, roof: profile.roofs, facade: profile.facade, openings: profile.openings },
            executablePath: { massing: "create_architectural_program / add_mass: strategy, levels, masses (outline or bounds + courtyardInset)",
              envelope: "stage_construction_envelope / develop_facade_zone: roof, design, masses, siteAreas, pergolas",
              structure: "stage_construction_assemblies / compose_architectural_assembly: components, forms, programs",
              operations: "develop_entrance, develop_facade_zone, compose_architectural_assembly, compose_double_height_space, add_connecting_bridge" },
            modelling: profile.modelling,
          }] : []).slice(0, 3),
          concepts: concepts.map((c) => ({ id: c.id, term: c.term, category: c.category, geometry: c.geometry, definition: c.definition,
            execution: !c.geometry ? "advisory" : { component: "place component", recipe: "place assembly", form: "author bounded geometry", native: "edit semantic model", composition: "compose model", approximate: "approximation" }[c.geometry.kind],
            ...(c.related ? { related: c.related } : {}), ...(c.placement ? { placement: c.placement } : {}),
            ...(c.check ? { inspection: c.check } : {}), ...(c.limits ? { limits: c.limits } : {}),
            provenance: "Studio-authored guidance; independent verification and professional review required",
            licence: "Studio-authored; project licence not specified here",
            references: c.sources ?? [],
            ...(aatFor(c.id) ? { aat: { id: aatFor(c.id)!.aat, attribution: AAT_ATTRIBUTION, licence: "ODC-By 1.0" } } : {}),
          })),
          blueprints: ref.blueprints.map((b) => ({ id: b.id, typology: b.typology, ifcClass: b.ifcClass })),
          monuments: monuments.map(({ id, name, place, built, style, material, components, source, metadataSource }) =>
            ({ id, name, place, built, style, material, components, source, metadataSource })),
          digest: [digest, ref.digest, describeMonuments(monuments)].filter(Boolean).join("\n\n"),
          knowledgeDigestBytes: bytes,
          truncated: false,
      };
      // Keep tool responses bounded as well as the narrative digest; remove lower-priority detail first.
      const size = () => new TextEncoder().encode(JSON.stringify(payload)).length;
      while (size() > 16_000 && payload.concepts.length) { payload.concepts.pop(); payload.truncated = true; }
      while (size() > 16_000 && payload.monuments.length) { payload.monuments.pop(); payload.truncated = true; }
      while (size() > 16_000 && payload.builders.length) { payload.builders.pop(); payload.truncated = true; }
      while (size() > 16_000 && payload.designDirections.length) { payload.designDirections.pop(); payload.truncated = true; }
      payload.count = payload.concepts.length;
      return { ok: true, data: { ...payload, retrievalPayloadBytes: new TextEncoder().encode(JSON.stringify(payload)).length } };
    },
  }),
  defineTool({
    name: "retrieve_reference_intelligence",
    description: "Retrieve curated architectural reference blueprints (Zones, Circulation, Structure, Levels 1-5 detailing) and IFC-aligned spatial rules.",
    schema: z.object({
      query: z.string().min(1).max(400),
      styles: z.array(z.string().max(40)).max(4).optional(),
      limit: z.number().int().min(1).max(4).optional(),
    }),
    run: (args) => {
      const ref = retrieveReferenceIntelligence(args.query, { styles: args.styles, limit: args.limit ?? 2, maxChars: 2200 });
      return { ok: true, data: ref };
    },
  }),
  defineTool({
    name: "create_spatial_program",
    description: "Validate and stage a general-purpose SpatialProgram (zones, functional spaces, adjacencies, vertical cores, environmental needs, and Levels 1-5 hierarchy) before writing geometry.",
    schema: z.object({ program: SpatialProgram }),
    run: (args, ctx) => {
      const parsed = SpatialProgram.safeParse(args.program);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      }
      const checked = validateSpatialProgram(parsed.data);
      if (!checked.ok) return { ok: false, error: checked.issues.join(" | ") };
      ctx.spatialProgram = parsed.data;
      return {
        ok: true,
        data: {
          typology: parsed.data.typology,
          exteriorGuidance: exteriorGuidance(parsed.data.typology),
          spaceCount: parsed.data.spaces.length,
          totalTargetAreaM2: Math.round(parsed.data.spaces.reduce((s, x) => s + x.targetAreaM2, 0)),
          verticalCores: parsed.data.circulation.verticalCores,
        },
      };
    },
  }),
  defineTool({
    name: "inspect_spatial_program",
    description: "Evaluate whether the compiled 3D model fulfills the staged SpatialProgram (areas, circulation cores, entries, interior assemblies).",
    schema: emptySchema,
    run: (_args, ctx) => {
      const program = ctx.spatialProgram;
      if (!program) return { ok: false, error: "No spatial program has been staged yet." };
      if (!ctx.model) return { ok: true, data: { typology: program.typology,
        spaces: program.spaces.map(({ id, name, level, targetAreaM2, adjacentTo }) => ({ id, name, level, targetAreaM2, adjacentTo })) } };
      const result = evaluateSpatialFulfillment(program, ctx.model);
      return { ok: true, data: { ok: result.ok, coverageRatio: result.coverageRatio, spaces: result.spaces, findings: result.findings.slice(0, 6) } };
    },
  }),
  defineTool({
    name: "retrieve_precedents",
    description: "Retrieve documented architectural precedents (with Wikidata items) and compositional strategies matching the query and styles.",
    schema: z.object({
      query: z.string().min(1).max(400),
      styles: z.array(z.string().max(40)).max(4).optional(),
      limit: z.number().int().min(1).max(6).optional(),
    }),
    run: (args) => {
      const matches = precedentsForText(args.query, args.styles ?? [], args.limit ?? 3);
      return {
        ok: true,
        data: {
          count: matches.length,
          precedents: matches.map(({ precedent, reasons }) => ({
            id: precedent.id,
            name: precedent.name,
            wikidata: precedent.wikidata,
            built: precedent.built,
            place: precedent.place,
            reasons,
            strategies: precedent.strategies.map((s) => ({ strategy: s.strategy, goal: s.goal })),
          })),
          digest: describePrecedents(matches, 1200),
        },
      };
    },
  }),
  defineTool({
    name: "inspect_geometry",
    description: "Inspect the model inventory. When needed request wall dimensions, a mass recipe or one slab outline and its openings for stair and room planning.",
    schema: z.object({ wallIds: z.array(z.string().max(60)).max(12).optional(), massId: z.string().max(60).optional(), slabId: z.string().max(60).optional() }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet. Execute a construction program first." };
      const validation = validateGeometry(ctx.model);
      const m = ctx.model;
      return {
        ok: true,
        data: {
          summary: `${m.walls.length} walls, ${m.openings.length} openings, ${m.rooms?.length ?? 0} rooms and ${m.forms?.length ?? 0} forms in ${m.units}.`,
          elements: {
            levels: (m.levels ?? []).map((l) => ({ id: l.id, name: l.name, base: l.base, height: l.height })),
            wallIds: m.walls.slice(0, 40).map((w) => w.id),
            walls: (args.wallIds?.length ? m.walls.filter(({ id }) => args.wallIds!.includes(id)) : m.walls.slice(0, 8))
              .map(({ id, a, b, levelId, thickness, height }) => ({ id, a, b, levelId, thickness, height })),
            openingIds: m.openings.slice(0, 40).map((o) => ({ id: o.id, kind: o.kind, wallId: o.wallId })),
            roomIds: (m.rooms ?? []).slice(0, 30).map((r) => ({ id: r.id, label: r.label, levelId: r.levelId })),
            slabs: (m.slabs ?? []).slice(0, 18).map(({ id, levelId, role, holes, outline }) => ({ id, levelId, role,
              voidCount: holes?.length ?? 0, ...(id === args.slabId ? { outline, holes: holes ?? [] } : {}) })),
            stairIds: (m.stairs ?? []).map((s) => ({ id: s.id, label: s.label })),
            formIds: (m.forms ?? []).slice(0, 40).map((f) => ({ id: f.id, label: f.label, kind: f.kind, role: f.role })),
            editableMasses: (m.editableMasses ?? []).map(({ id, recipe, memberIds }) => ({ id, label: recipe.label ?? id, memberCount: memberIds.length,
              ...(id === args.massId ? { recipe, memberIds: memberIds.slice(0, 160) } : {}) })),
            legacyMassCandidates: ctx.savedPlan ? compiledMassRecipes(m, ctx.savedPlan).filter(({ id }) => !m.editableMasses?.some((mass) => mass.id === id))
              .map(({ id, recipe }) => ({ id, label: recipe.label ?? id, verification: "Recompile and match existing members before editing" })) : [],
            coupledMassCandidates: (ctx.compiledPlan ?? ctx.revisedSavedPlan ?? ctx.savedPlan) ?
              compiledMassCandidates((ctx.compiledPlan ?? ctx.revisedSavedPlan ?? ctx.savedPlan)!).filter(({ id }) =>
                !m.editableMasses?.some((mass) => mass.id === id) && m.footprints?.some((footprint) => footprint.id.startsWith(`${id}-`)))
                .map(({ id, label }) => ({ id, label, verification: "Edit one source mass at a time. Shared boundaries and saved dependencies are checked before changes." })) : [],
          },
          validation: { ...validation, errors: validation.errors.slice(0, 6), warnings: validation.warnings.slice(0, 6) },
        },
      };
    },
  }),
  defineTool({
    name: "inspect_spatial_relationships",
    description: "Inspect hierarchical assemblies, vertical stacking (restsOn), storey footprints, and room-wall topology in the current model.",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const m = ctx.model;
      return {
        ok: true,
        data: {
          levels: m.levels ?? [],
          assemblies: m.assemblies ?? [],
          footprints: (m.footprints ?? []).map((fp) => ({ id: fp.id, base: fp.base, height: fp.height, void: Boolean(fp.void), vertices: fp.outline.length })),
          rooms: (m.rooms ?? []).map((r) => ({ id: r.id, label: r.label, levelId: r.levelId, wallIds: r.wallIds })),
          restsOnGraph: (m.forms ?? []).filter((f) => f.restsOn).map((f) => ({ id: f.id, restsOn: f.restsOn, base: f.base })),
        },
      };
    },
  }),
  defineTool({
    name: "inspect_model_dimensions",
    description: "Compute overall width, depth, height, storey count, and element counts of the current compiled model.",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const report = inspectModel(ctx.model, { reference: ctx.reference, aspect: ctx.aspect, spatialProgram: ctx.compiledSpatialProgram ?? ctx.spatialProgram });
      return { ok: true, data: { dimensions: report.dimensions, units: ctx.model.units } };
    },
  }),
  defineTool({
    name: "inspect_component_relationships",
    description: "Inspect component extents, instance counts and support relationships. Supply element or assembly IDs to get the editable component parameters for a targeted correction.",
    schema: z.object({ selection: z.array(z.string().min(1).max(60)).min(1).max(12).optional() }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const scope = args.selection ? selectionScope(ctx.model, args.selection) : null;
      const matches = (ctx.model.forms ?? []).filter((form) => !scope || scope.has(form.id));
      if (scope && !matches.length) return { ok: false, error: "No parametric or mesh forms match those IDs." };
      const forms = (scope ? matches.slice(0, 12) : matches).map((form) => ({
        id: form.id,
        label: form.label,
        kind: form.kind,
        role: form.role,
        base: form.base,
        assemblyId: form.assemblyId,
        restsOn: form.restsOn,
        instanceCount: form.instances?.length ?? 1,
        semanticEditable: form.kind !== "mesh",
        ...(form.kind === "component" ? {
          componentType: form.component.type,
          ...(scope ? { parameters: form.component } : {}),
          extent: componentExtent(form.component),
          ...(form.component.type === "seating" ? { seats: seatingCapacity(form.component) } : {}),
        } : {}),
        ...(form.kind === "mesh" ? { sourceProgram: form.sourceProgram ?? null } : {}),
      }));
      return { ok: true, data: { formCount: matches.length, forms, truncated: matches.length > forms.length } };
    },
  }),
  defineTool({
    name: "inspect_selections",
    description: "Resolve the exact affected element scope (dependent storeys, rooms, assemblies, restsOn children) for selected element ids.",
    schema: z.object({ selection: z.array(z.string().min(1).max(60)).min(1).max(20) }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const scope = [...selectionScope(ctx.model, args.selection)];
      return { ok: true, data: { selection: args.selection, expandedScope: scope } };
    },
  }),
  defineTool({
    name: "build_reference_model",
    description: "Build the editable model of the attached reference now. Submit the visible architecture in one plan using metres and plan axes x right and y away from the front. Use openEdge for a slab edge without a wall, windowRun for repeated windows, galleries for circular decks with coordinated guards and supports, and named parametric forms for other railings, roofs and planters. Record only visible features from the indexed image. Stair arrivals need an upper slab opening or an exterior slab edge.",
    schema: z.object({ plan: ReferenceConstructionPlan }),
    run: ({ plan }, ctx) => {
      if (!ctx.referenceBuild || !ctx.sourceCount || ctx.model || ctx.drawing || ctx.conceptOptions?.length) {
        return { ok: false, error: "Reference construction requires an attached source and no active model." };
      }
      const confirmed = ctx.facts?.find(({ key, provenance, unit }) =>
        key === "building.uniform_storey_height" && provenance === "confirmed" && unit === "m");
      const parsed = ConstructionPlan.safeParse({
        ...plan, referenceIntent: "reconstruction",
        levels: plan.levels.map((level) => ({ ...level, height: confirmed ? Number(confirmed.value) : level.height })),
      });
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues.slice(0, 4).map(({ path, message }) => `${path.join(".")}: ${message}`).join(" | ") };
      }
      ctx.rejectedFlight = undefined;
      const result = executeArchitecturalTool("execute_construction_program", { plan: parsed.data }, ctx);
      if (result.ok) return result;
      const proposal = parsed.data;
      const index = proposal.stairs?.findIndex((flight) => result.error.includes("Stair " + flight.name + " ")) ?? -1;
      const flight = proposal.stairs?.[index];
      if (!flight || !proposal.levels[flight.from + 1]) return result;
      ctx.rejectedFlight = { plan: proposal, index };
      const upper = proposal.levels[flight.from + 1];
      const local = {
        operation: "repair_reference_flight", stair: `stair-${index + 1}`, slab: `level-${flight.from + 2}-slab`,
        actual: { path: flight.path, width: flight.width, landing: flight.landing, voids: upper.voids },
        required: "Full-width deck edge at upper floor datum or contained opening",
        perimeter: upper.perimeter.map(({ at }) => at),
        decks: proposal.forms?.filter(f => f.role === "balcony" || f.role === "bridge").slice(0, 4)
          .map(f => ({ label: f.label, kind: f.kind, level: f.level, outline: f.outline?.slice(0, 8) })),
        galleries: proposal.galleries?.map(g => g.name),
        protected: ctx.facts?.filter(f => f.provenance === "confirmed").map(f => [f.key, f.value, f.unit]),
        alternatives: ["End at a slab or named deck edge", "Supply a contained stairwell", "Add an explicit bridge landing if supported by the source"],
      };
      return { ok: false, error: result.error + " " + JSON.stringify(local) };
    },
  }),
  defineTool({
    name: "repair_reference_flight",
    description: "Patch only the rejected stair of the current unbuilt reference. Preserve all other geometry. Use voidIndex to replace one stair void, or remove that void by supplying its index without an opening. Omit both to preserve voids. A new rectangular or polygonal bridge uses landingOutline and a landing name. Omit landing for the main slab.",
    schema: z.object({
      stair: z.string().max(60), path: ConstructionPlan.shape.stairs.unwrap().element.shape.path,
      landing: z.string().trim().min(1).max(60).optional(), voidIndex: z.number().int().min(0).max(7).optional(),
      opening: ConstructionPlan.shape.levels.element.shape.voids.unwrap().element.optional(),
      landingOutline: ConstructionPlan.shape.levels.element.shape.voids.unwrap().element.optional(),
    }),
    run: (args, ctx) => {
      const rejected = ctx.rejectedFlight;
      if (!ctx.referenceBuild || ctx.model || !rejected || args.stair !== `stair-${rejected.index + 1}`)
        return { ok: false, error: "Only the current rejected flight can be repaired." };
      const plan = structuredClone(rejected.plan);
      const flight = plan.stairs![rejected.index];
      const upper = plan.levels[flight.from + 1];
      if (args.voidIndex !== undefined) {
        const hole = upper.voids?.[args.voidIndex];
        if (!hole || !pointInPolygon(flight.path.at(-1)!, hole))
          return { ok: false, error: "Only a void containing the rejected arrival can be replaced." };
        upper.voids!.splice(args.voidIndex, 1);
      }
      if (args.opening) upper.voids = [...(upper.voids ?? []), args.opening];
      if (args.landingOutline) {
        if (!args.landing || plan.forms?.some(f => f.label === args.landing) || plan.galleries?.some(g => g.name === args.landing))
          return { ok: false, error: "A new bridge needs a unique landing name." };
        if (!args.landingOutline.some(p => pointInPolygon(p, upper.perimeter.map(e => e.at))))
          return { ok: false, error: "Connect the opposite edge of the bridge to the upper floor." };
        plan.forms = [...(plan.forms ?? []), { label: args.landing, role: "bridge", kind: "extrude",
          level: flight.from + 1, outline: args.landingOutline, offset: -upper.slabThickness, height: upper.slabThickness }];
      }
      flight.path = args.path;
      flight.landing = args.landing;
      return executeArchitecturalTool("build_reference_model", { plan }, ctx);
    },
  }),
  defineTool({
    name: "create_architectural_program",
    description: "Stage the building structure. Model the perimeter, partitions, room outlines keyed by spatial program id, openings and levels. For faithful image reconstruction, record referenceFeatures and tie observed geometry to the source with visibleIn. Include references, roof, materials and assumptions. Choose named physical finishes and initial lighting and framing when the brief specifies them.",
    schema: z.object({ plan: ConstructionPlan }),
    run: (args, ctx) => {
      if (ctx.conceptOptions) return { ok: false, error: "Select a saved concept before replacing the construction plan." };
      const parsed = ConstructionPlan.safeParse(args.plan);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      }
      const merged = withPendingDefinitions(parsed.data, ctx.pendingDefinitions);
      if (!merged.success) return { ok: false, error: merged.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      if (merged.data.referenceIntent === "reconstruction" && !merged.data.referenceFeatures?.length) {
        return { ok: false, error: "Record the major visible details in referenceFeatures before staging the reconstruction." };
      }
      ctx.plan = merged.data;
      ctx.conceptOptions = undefined;
      ctx.conceptPreviews = undefined;
      ctx.pendingDefinitions = [];
      return {
        ok: true,
        data: {
          title: merged.data.title,
          levels: merged.data.levels.length,
          masses: merged.data.masses?.length ?? 0,
          forms: merged.data.forms?.length ?? 0,
          programDefinitions: merged.data.programs?.definitions.length ?? 0,
          programInstances: merged.data.programs?.instances.length ?? 0,
          components: merged.data.components?.length ?? 0,
        },
      };
    },
  }),
  defineTool({
    name: "stage_construction_storey",
    description: "Append or revise one uncompiled storey by zero-based index. Keep spatial program ids. Optionally replace its outdoor areas and stairs arriving from the storey below. Omit either list to retain the existing entries.",
    schema: z.object({
      index: z.number().int().min(0).max(MAX_CONSTRUCTION_LEVELS - 1), storey: ConstructionPlan.shape.levels.element,
      outdoorAreas: z.array(ConstructionPlan.shape.siteAreas.unwrap().element.omit({ level: true })).max(16).optional(),
      arrivalStairs: z.array(ConstructionPlan.shape.stairs.unwrap().element.omit({ from: true })).max(24).optional(),
    }),
    run: ({ index, storey, outdoorAreas, arrivalStairs }, ctx) => {
      if (!ctx.plan || ctx.model) return { ok: false, error: "Stage a primary construction plan before editing uncompiled storeys." };
      if (ctx.conceptOptions) return { ok: false, error: "Select a saved concept before revising storeys." };
      if (index > ctx.plan.levels.length) return { ok: false, error: "Storeys must be added in order without skipping an index." };
      if (index === 0 && arrivalStairs?.length) return { ok: false, error: "Stairs arriving from a lower storey require an upper storey index." };
      const levels = [...ctx.plan.levels];
      levels[index] = storey;
      const siteAreas = outdoorAreas ? [
        ...(ctx.plan.siteAreas ?? []).filter(({ level }) => (level ?? 0) !== index),
        ...outdoorAreas.map((area) => ({ ...area, level: index })),
      ] : ctx.plan.siteAreas;
      const stairs = arrivalStairs ? [
        ...(ctx.plan.stairs ?? []).filter(({ from }) => from !== index - 1),
        ...arrivalStairs.map((stair) => ({ ...stair, from: index - 1 })),
      ] : ctx.plan.stairs;
      const staged = ConstructionPlan.safeParse({ ...ctx.plan, levels, siteAreas, stairs });
      if (!staged.success) return { ok: false, error: staged.error.issues.slice(0, 5).map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ") };
      ctx.plan = staged.data;
      return { ok: true, data: { index, storeys: levels.length, rooms: storey.rooms?.map(({ spaceId }) => spaceId) ?? [] } };
    },
  }),
  defineTool({
    name: "inspect_reusable_assemblies",
    description: "List reusable assembly definitions from the saved model or prior workspace models, or retrieve one by key. Set stage: true to stage a retrieved definition into the current construction program.",
    schema: z.object({ key: z.string().regex(/^[a-z][a-z0-9]{0,8}$/).optional(), stage: z.boolean().optional() }),
    run: (args, ctx) => {
      ctx.needsAssemblyTools = true;
      const merged = new Map<string, NonNullable<ConstructionPlan["programs"]>["definitions"][number]>();
      for (const d of [
        ...(ctx.savedDefinitions ?? []),
        ...(ctx.savedPlan?.programs?.definitions ?? []),
        ...(ctx.plan?.programs?.definitions ?? []),
        ...(ctx.pendingDefinitions ?? []),
      ]) {
        merged.set(d.key, d);
      }
      const definitions = [...merged.values()];
      if (!definitions.length) return { ok: false, error: "No saved reusable assembly definitions are available yet." };
      if (args.key) {
        const definition = merged.get(args.key);
        if (!definition) return { ok: false, error: "No saved assembly has that key." };
        const copy = structuredClone(definition);
        if (args.stage) {
          if (ctx.plan) {
            const existing = ctx.plan.programs?.definitions ?? [];
            const updated = [...existing.filter((d) => d.key !== copy.key), copy];
            if (updated.length > 12) return { ok: false, error: "At most 12 reusable assembly definitions may be staged." };
            ctx.plan = {
              ...ctx.plan,
              programs: { definitions: updated, instances: ctx.plan.programs?.instances ?? [] },
            };
          } else {
            const nextPending = [...(ctx.pendingDefinitions ?? []).filter((d) => d.key !== copy.key), copy];
            if (nextPending.length > 12) return { ok: false, error: "At most 12 reusable assembly definitions may be staged." };
            ctx.pendingDefinitions = nextPending;
          }
        }
        return { ok: true, data: { definition: copy, staged: Boolean(args.stage) } };
      }
      return { ok: true, data: { definitions: definitions.map(({ key, label, role, variables }) => ({ key, label, role, variables: variables ?? [] })) } };
    },
  }),
  defineTool({
    name: "create_reusable_assembly",
    description: "Validate and register or update a reusable parametric assembly definition in the staged architectural program.",
    schema: z.object({ definition: Programs.shape.definitions.element }),
    run: (args, ctx) => {
      const parsed = Programs.shape.definitions.element.safeParse(args.definition);
      if (!parsed.success) {
        return { ok: false, error: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      }
      const definitionsByKey = new Map([...(ctx.savedDefinitions ?? []), ...(ctx.plan?.programs?.definitions ?? []),
        ...(ctx.pendingDefinitions ?? []), parsed.data].map((definition) => [definition.key, definition]));
      const checked = compileProgramsToForms({ definitions: [...definitionsByKey.values()],
        instances: [{ key: "preview", definition: parsed.data.key, at: [0, 0] }] }, ctx.model?.levels ?? [], 3.2, "proposed");
      if (checked.issues.length || !checked.forms.length) return { ok: false,
        error: checked.issues.slice(0, 4).join(" | ") || "A reusable assembly must compile to at least one component or form." };
      if (!ctx.plan) {
        const definitions = [...(ctx.pendingDefinitions ?? []).filter((item) => item.key !== parsed.data.key), parsed.data];
        if (definitions.length > 12) return { ok: false, error: "At most 12 reusable assembly definitions may be staged." };
        ctx.pendingDefinitions = definitions;
        return {
          ok: true,
          data: { staged: true, key: parsed.data.key, definitionCount: definitions.length },
        };
      }
      const existing = ctx.plan.programs?.definitions ?? [];
      const definitions = [...existing.filter((d) => d.key !== parsed.data.key), parsed.data];
      if (definitions.length > 12) return { ok: false, error: "At most 12 reusable assembly definitions may be staged." };
      ctx.plan = {
        ...ctx.plan,
        programs: { definitions, instances: ctx.plan.programs?.instances ?? [] },
      };
      return { ok: true, data: { registered: true, key: parsed.data.key, definitionCount: definitions.length } };
    },
  }),
  defineTool({
    name: "place_taj_dome_assembly",
    description: "Place the actual source-built Taj Mahal drum, dome, lotus crown and finial on a newly compiled model, scaled and positioned in metres.",
    schema: z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,38}$/), radius: z.number().positive().max(1000), center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]), base: z.number().min(0).max(100000) }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "Construct a model before placing the Taj assembly." };
      if (ctx.model.units !== "m") return { ok: false, error: "The source assembly currently requires model units in metres." };
      let source: ReturnType<typeof canonicalTajAssembly>;
      try { source = canonicalTajAssembly(args); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the source assembly." }; }
      return placeSourceAssembly(ctx, source);
    },
  }),
  defineTool({
    name: "place_rakuraku_handrail",
    description: "Build and place the pinned rakuraku-IFC source handrail as selectable canonical rail and post parts on a newly compiled metre model.",
    schema: rakurakuHandrailParameters,
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "Construct a model before placing a handrail." };
      if (ctx.model.units !== "m") return { ok: false, error: "The source handrail requires model units in metres." };
      try { return placeSourceAssembly(ctx, canonicalRakurakuHandrail(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the handrail." }; }
    },
  }),
  defineTool({
    name: "place_rakuraku_window",
    description: "Place a source-built window frame, sash and glazing in a prepared opening on a newly compiled metre model. This does not cut the host wall.",
    schema: rakurakuWindowParameters,
    run: (args, ctx) => {
      if (ctx.model?.units !== "m") return { ok: false, error: "Construct a model in metres before placing the source window." };
      try { return placeSourceAssembly(ctx, canonicalRakurakuWindow(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the window." }; }
    },
  }),
  defineTool({
    name: "place_rakuraku_folded_roof",
    description: "Place a pinned rakuraku-IFC folded metal roofing panel of one to three ribs on a newly compiled metre model. Place successive panels to cover a roof.",
    schema: rakurakuRoofParameters,
    run: (args, ctx) => {
      if (ctx.model?.units !== "m") return { ok: false, error: "Construct a model in metres before placing the roofing panel." };
      try { return placeSourceAssembly(ctx, canonicalRakurakuRoof(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the roofing panel." }; }
    },
  }),
  defineTool({
    name: "place_rakuraku_parapet",
    description: "Place the pinned rakuraku-IFC parapet upstand and coping as selectable parts on a newly compiled metre model.",
    schema: rakurakuParapetParameters,
    run: (args, ctx) => {
      if (ctx.model?.units !== "m") return { ok: false, error: "Construct a model in metres before placing the parapet." };
      try { return placeSourceAssembly(ctx, canonicalRakurakuParapet(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the parapet." }; }
    },
  }),
  defineTool({
    name: "place_taj_minaret_assembly",
    description: "Place the pinned Taj Mahal source minaret, including its balconies and chhatri, on a newly compiled model. Height and orientation are adapted in metres.",
    schema: tajMinaretParameters,
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "Construct a model before placing the Taj minaret." };
      if (ctx.model.units !== "m") return { ok: false, error: "The source assembly currently requires model units in metres." };
      try { return placeSourceAssembly(ctx, canonicalTajMinaret(args)); }
      catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Could not build the source assembly." }; }
    },
  }),
  defineTool({
    name: "place_taj_dome_shell",
    description: "Place the actual Taj Mahal upstream dome shell on a newly constructed model, scaled and positioned in metres. The source's separate crown, drum and finial are not included.",
    schema: z.object({ id: z.string().min(1).max(60), radius: z.number().positive().max(1000), center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]), base: z.number().min(0).max(100000) }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "Construct a model before placing the dome shell." };
      if (ctx.model.units !== "m") return { ok: false, error: "The source dome placement currently requires model units in metres." };
      const form = buildTajDome(args);
      const operation: ModelOperation = { kind: "add_form", form };
      const result = applyOperations(ctx.model, [operation], { provenance: "proposed" });
      if (!result.ok) return { ok: false, error: result.refusals.map((item) => item.message).join(" | ") };
      ctx.model = { ...result.model, forms: result.model.forms?.map((item) => item.id === form.id ? { ...item, provenance: "derived" as const } : item) };
      recordAppliedOperations(ctx, [operation]);
      return { ok: true, data: { id: form.id, source: form.kind === "mesh" ? form.sourceProgram : undefined, scope: "dome shell only" } };
    },
  }),
  defineTool({
    name: "execute_construction_program",
    description: "Compile the staged ConstructionPlan into validated deterministic 3D geometry. Stage it with create_architectural_program first.",
    schema: z.object({ plan: ConstructionPlan.optional() }),
    declarationSchema: emptySchema,
    run: (args, ctx) => {
      let plan = ctx.plan;
      let candidateSelection: ArchitecturalToolContext["conceptSelection"];
      if (ctx.conceptOptions?.length) {
        const index = ctx.requestedConceptIndex;
        const option = index === undefined ? undefined : ctx.conceptOptions[index];
        if (!option || !plan || index === undefined) return { ok: false, error: "Ask the user to select a saved option with ‘Select concept 1’, ‘Select concept 2’ or ‘Select concept 3’." };
        if (args.plan) return { ok: false, error: "Execute the saved option without providing a replacement plan." };
        candidateSelection = { index, name: option.name, rationale: option.rationale, baseline: plan };
        plan = { ...plan, ...option.changes };
      }
      if (args.plan) {
        const parsed = ConstructionPlan.safeParse(args.plan);
        if (!parsed.success) {
          return { ok: false, error: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
        }
        const merged = withPendingDefinitions(parsed.data, ctx.pendingDefinitions);
        if (!merged.success) return { ok: false, error: merged.error.issues.slice(0, 4).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
        plan = merged.data;
        ctx.plan = plan;
      }
      if (!plan) return { ok: false, error: "No construction plan has been created yet." };
      const checkedPlan = ConstructionPlan.safeParse(plan);
      if (!checkedPlan.success) return { ok: false, error: checkedPlan.error.issues.slice(0, 4).map(({ path, message }) => `${path.join(".")}: ${message}`).join(" | ") };
      plan = checkedPlan.data;
      const unstaged = [...new Set(ctx.spatialProgram?.spaces.map(({ level }) => level)
        .filter((level) => level >= plan.levels.length))].sort((a, b) => a - b);
      if (unstaged.some((level) => level >= MAX_CONSTRUCTION_LEVELS)) {
        return { ok: false, error: `The spatial program exceeds the ${MAX_CONSTRUCTION_LEVELS}-storey construction limit. Revise the program before compiling.` };
      }
      if (unstaged.length) return { ok: false, error: `Stage storeys ${unstaged.map((level) => level + 1).join(", ")} required by the spatial program before compiling.` };
      const compiled = compileConstruction(plan, ctx.sourceCount, ctx.facts ?? [], ctx.spatialProgram);
      if (!compiled.geometry) {
        return { ok: false, error: compiled.issues.join(" | ") || "Construction plan failed compilation." };
      }
      if (candidateSelection?.baseline.references.length) {
        const baseline = compileConstruction(candidateSelection.baseline, ctx.sourceCount, ctx.facts, ctx.spatialProgram).geometry;
        if (!baseline || !preservesReferenceGeometry(baseline, compiled.geometry)) return { ok: false, error: "The selected option would change protected reference geometry." };
      }
      const model: Geometry = { ...compiled.geometry, ...(ctx.spatialProgram && !compiled.geometry.design ? { design: {
        typology: ctx.spatialProgram.typology, composition: "freeform", intent: ctx.spatialProgram.intent.slice(0, 240),
      } } : {}) };
      const spatialProgram = structuredClone(ctx.spatialProgram);
      const report = inspectToolModel(ctx, model, spatialProgram);
      ctx.model = model;
      ctx.conceptSelection = candidateSelection;
      ctx.compiledPlan = structuredClone(plan);
      ctx.pendingDefinitions = [];
      ctx.compiledSpatialProgram = spatialProgram;
      ctx.editsSinceCompilation = [];
      ctx.appliedOperations = [];
      return {
        ok: true,
        data: {
          warnings: compiled.issues,
          referenceCoverage: inspectReferenceCoverage(plan, model),
          ...inspectionFeedback(report),
        },
      };
    },
  }),
  defineTool({
    name: "validate_geometry",
    description: "Run architectural & geometric self-inspection on the current 3D model (all 13 geometry, topology, intersection, level, roof, and detail checks).",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      return { ok: true, data: inspectToolModel(ctx, ctx.model) };
    },
  }),
  defineTool({
    name: "capture_model_viewpoints",
    description: "Render actual visual captures (PNG images) and return camera metadata for exterior, elevation, axonometric, aerial, interior, or section views. Optionally pass focusElementIds for zoomed inspection of entrances, stairs, or roof junctions, detailLevel ('detail' for 640x440), or a section cut.",
    schema: z.object({
      views: z.array(ReferenceViewId).min(1).max(4).optional(),
      focusElementIds: z.array(z.string().min(1).max(60)).min(1).max(12).optional(),
      detailLevel: z.enum(["preview", "detail"]).optional(),
      section: z.object({ axis: z.enum(["x", "y", "z"]), position: z.number().min(5).max(95), flipped: z.boolean().optional() }).optional(),
      renderImages: z.boolean().optional(),
    }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const spec = prepareViewpointCapture(args, ctx);
      if (!spec.renderImages) return buildViewpointResult([], spec);
      return buildViewpointResult(renderModelViews(ctx.model, spec.requestedViews, spec.renderOptions), spec);
    },
  }),
  defineTool({
    name: "compare_model_against_reference",
    description: "Compare the compiled 3D model proportionally against the reviewed reference sketch model and produce overlay alignment metrics.",
    schema: emptySchema,
    run: (_args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      if (!ctx.reference) return { ok: false, error: "No reference SketchModel is attached to compare against." };
      const aspect = ctx.aspect ?? 1.333;
      const report = verifyAgainstReference(ctx.model, ctx.reference, aspect);
      const overlay = overlayFor(ctx.model, ctx.reference, aspect, report);
      return {
        ok: true,
        data: {
          metrics: report.metrics,
          findings: report.findings,
          overlayWallCount: overlay.walls.length,
          flaggedWallCount: overlay.walls.filter((w) => w.flagged).length,
        },
      };
    },
  }),
  defineTool({
    name: "apply_architectural_operation",
    description: "Apply one canonical edit using an advertised operation schema. Dependent operations may be grouped in apply_targeted_correction. A rejected edit preserves earlier successful work.",
    schema: z.object({ operation: z.unknown(), selection: editSelection }),
    run: ({ operation, selection }, ctx) => {
      const kind = operation && typeof operation === "object" && "kind" in operation ? operation.kind : undefined;
      if (typeof kind !== "string" || !isCanonicalEdit(kind) || !routedEdits(ctx).includes(kind)) {
        return { ok: false, error: "Use an advertised operation kind or discover the exact schema by editKind. The saved model was preserved." };
      }
      const exact = canonicalEditSchemas.get(kind)!.safeParse(operation);
      if (!exact.success) return { ok: false, error: `Invalid ${kind} operation. ${validationFields(exact.error)}. The saved model was preserved.` };
      return applyArchitecturalEdits(ctx, [ModelOperation.parse(exact.data)], selection);
    },
  }),
  defineTool({
    name: "apply_targeted_correction",
    description: "Apply validated, atomic targeted edit operations to fix defects in the current 3D model while protecting unrelated or confirmed elements.",
    schema: z.object({
      operations: z.array(WireOperation).min(1).max(12),
      selection: editSelection,
    }),
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const ops: ModelOperation[] = [];
      for (const wire of args.operations) {
        const checked = normaliseOperation(wire);
        if (!checked.ok) return { ok: false, error: checked.message };
        // Defense-in-depth: strip model-supplied `acknowledge` unless a server-verified user confirmation set the flag.
        const op = !ctx.allowConfirmedOverride && "acknowledge" in checked.operation
          ? ({ ...checked.operation, acknowledge: undefined } as ModelOperation)
          : checked.operation;
        ops.push(op);
      }
      return applyArchitecturalEdits(ctx, ops, args.selection);
    },
  }),
  defineTool({
    name: "configure_render_settings",
    description: "Configure lighting, solar direction, exposure, and camera composition for the preferred orbit or perspective view. Pass an empty cameraComposition to restore its default framing.",
    schema: SceneSettingsInput,
    run: (args, ctx) => {
      if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
      const operation: ModelOperation = { kind: "set_render_settings", ...args };
      const applied = applyOperations(ctx.model, [operation], { provenance: "proposed" });
      if (!applied.ok) return { ok: false, error: applied.refusals.map((r) => r.message).join(" | ") };
      if (canonicalJson(applied.model.sceneSettings) === canonicalJson(ctx.model.sceneSettings)) {
        return { ok: true, data: { sceneSettings: ctx.model.sceneSettings, revision: ctx.model.revision, unchanged: true } };
      }
      ctx.model = applied.model;
      recordAppliedOperations(ctx, [operation]);
      return {
        ok: true,
        data: {
          sceneSettings: applied.model.sceneSettings,
          revision: applied.model.revision,
          summary: applied.applied[0]?.summary,
        },
      };
    },
  }),
];

const TOOL_MAP = new Map<string, AnyToolSpec>(TOOLS.map((tool) => [tool.name, tool]));

/** Gemini-compatible FunctionDeclaration list derived directly from Zod schemas. */
export const ARCHITECTURAL_TOOL_DECLARATIONS: FunctionDeclaration[] = TOOLS.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parametersJsonSchema: toGeminiSchema(tool.declarationSchema ?? tool.schema),
}));

const chatStructureSchema = toGeminiSchema(z.object({ plan: ConstructionPlan.pick({
  title: true, references: true, levels: true, siteAreas: true, roof: true, materials: true, stairs: true, columns: true, assumptions: true,
  strategy: true, masses: true, design: true, referenceIntent: true, surfaceMaterials: true, sceneSettings: true,
}).partial({ assumptions: true }) }));
const routedEditDeclarations = new Map<string, object>();

/** Chat exposes the operations needed for the current stage. Vision keeps the full DSL. */
export function chatToolDeclarations(ctx: ArchitecturalToolContext, canEdit: boolean) {
  if (canEdit && ctx.referenceBuild && !ctx.model) {
    if (ctx.drawing || ctx.stagedReference) {
      const next = ctx.drawing ? "append_reference_" + ctx.drawing.remaining[0] : "start_reference_drawing";
      return ARCHITECTURAL_TOOL_DECLARATIONS.filter(tool => tool.name === next);
    }
    return ARCHITECTURAL_TOOL_DECLARATIONS.filter(({ name }) => name === "build_reference_model" || (ctx.rejectedFlight && name === "repair_reference_flight"));
  }
  const names = new Set(["discover_architectural_capabilities", "list_available_components", "retrieve_architectural_knowledge", "retrieve_reference_intelligence", "retrieve_precedents"]);
  if (ctx.reference || ctx.analysis) names.add("inspect_reference");
  if (ctx.model) {
    for (const tool of ["inspect_geometry", "inspect_spatial_program", "inspect_spatial_relationships", "inspect_model_dimensions",
      "inspect_component_relationships", "inspect_selections", "capture_model_viewpoints", "validate_geometry"]) names.add(tool);
    if (canEdit) {
      for (const tool of ["apply_targeted_correction", "configure_render_settings", "inspect_reusable_assemblies"]) names.add(tool);
      if (routedEdits(ctx).length) names.add("apply_architectural_operation");
      if (!ctx.spatialProgram) names.add("create_spatial_program");
    }
  } else if (canEdit) {
    names.add("create_spatial_program");
    names.add("inspect_reusable_assemblies");
    if (ctx.spatialProgram || ctx.plan) {
      names.add("inspect_spatial_program");
      if (!ctx.plan) names.add("create_architectural_program");
      else {
        names.add("stage_construction_storey");
        names.add("create_architectural_program");
        if (!ctx.conceptOptions?.length || ctx.requestedConceptIndex !== undefined) {
          names.add("execute_construction_program");
        }
      }
    }
  }
  if (canEdit && ctx.needsAssemblyTools) {
    names.add("create_reusable_assembly");
  }
  if (canEdit && ctx.requestedCapability === "assembly") {
    names.add("create_reusable_assembly");
    if (ctx.plan && !ctx.model) names.add("stage_construction_assemblies");
  }
  if (canEdit && ctx.plan && !ctx.model && ctx.requestedCapability === "envelope") names.add("stage_construction_envelope");
  if (canEdit && ctx.plan && !ctx.model && !ctx.conceptOptions) names.add("explore_architectural_concepts");
  if (ctx.model && ctx.reference && ctx.requestedCapability === "reference-review") names.add("compare_model_against_reference");
  if (ctx.model && (ctx.stage === "drawing" || ctx.requestedCapability === "drawing")) for (const tool of capabilityTools.drawing) names.add(tool);
  if (canEdit && ctx.model) for (const name of ctx.requestedSourceTools ?? []) names.add(name);
  const kinds = routedEdits(ctx);
  const cacheKey = kinds.join(",");
  let editDeclaration = routedEditDeclarations.get(cacheKey);
  if (kinds.length && !editDeclaration) {
    const schemas = kinds.map((kind) => canonicalEditSchemas.get(kind)!);
    const operation = schemas.length === 1 ? schemas[0] : z.union(schemas);
    editDeclaration = toGeminiSchema(z.object({ operation, selection: editSelection }));
    if (routedEditDeclarations.size >= 128) routedEditDeclarations.clear();
    routedEditDeclarations.set(cacheKey, editDeclaration);
  }
  return ARCHITECTURAL_TOOL_DECLARATIONS.filter((tool) => names.has(tool.name ?? "")).map((tool) => {
    if (tool.name === "create_architectural_program" && !ctx.sourceCount) return { ...tool, parametersJsonSchema: chatStructureSchema };
    if (tool.name === "apply_architectural_operation" && editDeclaration) return { ...tool, parametersJsonSchema: editDeclaration };
    return tool;
  });
}

/** Deterministic dispatcher executing one architectural tool call with schema validation. */
function validationFields(error: z.ZodError) {
  return error.issues.slice(0, 4).map(({ path, message }) => path.length ? `${path.join(".")}: ${message}` : message).join(" | ");
}

function prepareViewpointCapture(
  args: { views?: ReferenceView[]; focusElementIds?: string[]; detailLevel?: "preview" | "detail"; section?: { axis: "x" | "y" | "z"; position: number; flipped?: boolean }; renderImages?: boolean },
  ctx: ArchitecturalToolContext,
) {
  const model = ctx.model!;
  const station = interiorStation(model);
  const pref = model.sceneSettings?.preferredView;
  const preferredView = isReferenceView(pref) ? pref : undefined;
  const requestedViews: ReferenceView[] = args.views?.length
    ? [...new Set(args.views)]
    : args.section
      ? ["sectional-perspective", "section"]
      : preferredView
        ? [...new Set<ReferenceView>([preferredView, "perspective", "front", ...(station ? (["interior"] as const) : (["top"] as const))])]
        : station ? ["perspective", "front", "interior"] : ["perspective", "front", "top"];
  const renderImages = args.renderImages !== false;
  const size = args.detailLevel === "detail" ? { width: 640, height: 440 } : { width: 480, height: 320 };
  const renderOptions = {
    ...size,
    ...(args.focusElementIds?.length ? { focusElementIds: args.focusElementIds } : {}),
    ...(args.section ? { section: { ...args.section, flipped: Boolean(args.section.flipped) } } : {}),
  };
  return { station, requestedViews, renderImages, renderOptions, focusElementIds: args.focusElementIds, revision: model.revision ?? 0 };
}

function buildViewpointResult(rendered: RenderedModelView[], spec: ReturnType<typeof prepareViewpointCapture>): ToolCallResult {
  return {
    ok: true,
    data: {
      revision: spec.revision,
      capturedViews: rendered.map((r) => ({ view: r.view, label: r.label, width: r.width, height: r.height })),
      views: Object.entries(referenceViews).map(([id, s]) => ({ id, ...s })),
      interiorStation: spec.station,
      ...(spec.focusElementIds?.length ? { focusedElementIds: spec.focusElementIds } : {}),
      ...(rendered.some((r) => r.sampled) ? {
        samplingNotice: "The software preview reduced or sampled geometry to stay within its 60,000-triangle and per-mesh 250-instance limits. Check canonical geometry before treating missing detail as a model defect.",
      } : {}),
    },
    ...(rendered.length ? {
      _images: rendered.map((r) => ({ name: `${r.label} (${r.view})`, mimeType: "image/png" as const, data: r.pngBase64 })),
    } : {}),
  };
}

export function executeArchitecturalTool(name: string, rawArgs: unknown, ctx: ArchitecturalToolContext): ToolCallResult {
  const tool = TOOL_MAP.get(name);
  if (!tool) return { ok: false, error: `Unknown architectural tool "${name}".` };
  let args: unknown = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
    ? normaliseWireInput(rawArgs as Record<string, unknown>, new Set(["swing", "side", "region", "elementId", "paneGrid"]))
    : rawArgs ?? {};
  if (name === "create_architectural_program" && typeof args === "object" && args && "plan" in args && args.plan && typeof args.plan === "object") {
    const plan = { ...args.plan } as Record<string, unknown>;
    // Tool payloads sometimes use null to mean omitted. Leave required design fields untouched.
    for (const key of ["assumptions", "alternatives", "components", "concepts", "design", "forms", "masses", "programs", "siteAreas", "stairs"]) {
      if (plan[key] === null) delete plan[key];
    }
    args = { ...args, plan };
  }
  const parsed = tool.schema.safeParse(args);
  if (!parsed.success) {
    if (name === "build_reference_model" && ctx.referenceBuild && !ctx.plan && !ctx.model) {
      ctx.stagedReference = true;
      return { ok: false, error: validationFields(parsed.error).slice(0, 480) +
        ". No plan accepted. Send only the shell via start_reference_drawing. Use landscape components for trees." };
    }
    return { ok: false, error: `${name}: ${validationFields(parsed.error)}. Correct the listed fields using this tool's declared schema. Existing work was preserved.` };
  }
  const out = tool.run(parsed.data, ctx);
  return "ok" in out && typeof out.ok === "boolean" ? out as ToolCallResult : { ok: true, data: out };
}

/** Async runtime dispatcher yielding cooperatively during software rendering while keeping sync tests intact. */
export async function executeArchitecturalToolAsync(name: string, rawArgs: unknown, ctx: ArchitecturalToolContext): Promise<ToolCallResult> {
  if (name !== "capture_model_viewpoints") return executeArchitecturalTool(name, rawArgs, ctx);
  const tool = TOOL_MAP.get(name);
  if (!tool) return { ok: false, error: `Unknown architectural tool "${name}".` };
  const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
    ? normaliseWireInput(rawArgs as Record<string, unknown>, new Set(["swing", "side", "region", "elementId", "paneGrid"]))
    : rawArgs ?? {};
  const parsed = tool.schema.safeParse(args);
  if (!parsed.success) {
    return { ok: false, error: `${name}: ${validationFields(parsed.error)}. Correct the listed fields using this tool's declared schema. Existing work was preserved.` };
  }
  if (!ctx.model) return { ok: false, error: "No compiled 3D geometry exists yet." };
  const spec = prepareViewpointCapture(parsed.data as Parameters<typeof prepareViewpointCapture>[0], ctx);
  if (!spec.renderImages) return buildViewpointResult([], spec);
  ctx.signal?.throwIfAborted();
  const model = ctx.model;
  const cache = ctx.renderCache?.get(model) ?? new Map<string, RenderedModelView>();
  ctx.renderCache?.set(model, cache);
  const optionsKey = canonicalJson(spec.renderOptions);
  const viewKey = (view: ReferenceView) => `${spec.revision}:${view}:${optionsKey}`;
  const missing = spec.requestedViews.filter((view) => !cache.has(viewKey(view)));
  if (missing.length) {
    const rendered = await renderModelViewsAsync(model, missing, { ...spec.renderOptions, signal: ctx.signal });
    for (const view of rendered) cache.set(viewKey(view.view), view);
  }
  return buildViewpointResult(spec.requestedViews.map((view) => cache.get(viewKey(view))!), spec);
}
