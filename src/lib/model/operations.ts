import polygon, { type MultiPolygon } from "polygon-clipping";
import { z } from "zod";
import { validateGeometry, polygonArea, pointInPolygon, segmentInsideRing, distanceToSegment } from "@/lib/geometry/validate";
import { wallPath } from "@/lib/geometry/wall-path";
import { onSolidSlab, roomBoundary, roomEnclosure, roomOverlap, siteAreaFits } from "@/lib/geometry/room-boundary";
import { METRES_PER } from "@/lib/geometry/units";
import { ASSEMBLY_ROLES, CameraComposition, Geometry, LightingPreset } from "@/lib/vision/schemas";
import { DoorSwing, PaneGrid, Programs, RoofDrainage } from "@/lib/vision/construction-schema";
import { compileProgramsToForms } from "@/lib/vision/construction";
import { compileMasses } from "@/lib/vision/massing";
import { Form as FormSchema, formClipPlane, formCurveKinds, formInstance, formPoint, formProfile, formRoles, isRoofReplacement, loftProfileStages, resolveLoftProfiles } from "@/lib/geometry/form-schema";
import type { Form as ParametricForm } from "@/lib/geometry/form-schema";
import { COMPONENT_CHOICES, ARCH_SHAPES, SCREEN_PATTERNS, ComponentWire, componentFromWire } from "@/lib/geometry/component-schema";
import { FACADE_FIELDS, FacadeSpec, facadeFor } from "@/lib/geometry/facade-schema";
import { exteriorSide } from "@/lib/geometry/exterior-side";
import { COMPONENT_ROLE, dependents, formTop, restack } from "@/lib/geometry/form-stack";
import { buildArchitecturalAssembly, buildConnectingBridge, buildDoubleHeightSpace, buildEntranceAssembly, selectExteriorWalls } from "@/lib/architecture/assemblies";
import { concept, expandConcept } from "@/lib/architecture/knowledge";
import { applyEdit, isConfirmed } from "./canonical";
import { MATERIAL_NAMES, materialColour, type MaterialName } from "./materials";
import { EditableMass, MassRecipe, massFingerprint } from "./mass-schema";

// Structured operations on the canonical model. A language model may propose these, but it never writes
// geometry itself: every operation is checked against a closed list of kinds, against the current model, and
// against the rule that nothing outside the operation's own targets may change. The whole plan is atomic.
// Lengths are in the model's units (`model.units`).

const Point = z.tuple([z.number().finite(), z.number().finite()]);
const Id = z.string().min(1).max(60);
const Length = z.number().positive().max(200);
const Material = z.enum(MATERIAL_NAMES as [MaterialName, ...MaterialName[]]);
const Surface = z.enum(["floor", "walls", "ceiling", "roof"]);
const OpeningAssembly = z.enum(["open", "glazed", "solid"]);
const FacadeSide = z.enum(["front", "rear", "left", "right"]);
const AssemblySystem = z.enum([
  "continuous-jaali",
  "double-skin-envelope",
  "courtyard-arcade",
  "diagrid-exoskeleton",
  "folded-plate-roof",
  "sculptural-canopy",
  "recessed-colonnade",
  "civic-forecourt",
]);
const MassBounds = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  width: Length,
  depth: Length,
  rotationDeg: z.number().min(-360).max(360).optional(),
}).describe("Center-based rectangle { x, y, width, depth, rotationDeg? } used when outline is omitted.");
/** Component parameters an edit may set: the spec's own field names, plus the placement rotation. */
const COMPONENT_FIELDS = ["rotation", "radius", "topRadius", "height", "rise", "width", "length", "depth", "span", "thickness",
  "springing", "pierWidth", "stepHeight", "inset", "size", "cell", "entablature", "ring", "openingWidth", "openingHeight",
  "capHeight", "finial", "bays", "openings", "steps", "count", "sides", "ribs", "bands", "stages", "flying",
  "profile", "arch", "shape", "plan", "cap", "order", "pattern", "blind", "columns", "layers", "pediment", "half", "framed", "fluted",
  "rows", "rowSpacing", "seatSpacing", "seatWidth", "seatDepth", "seatHeight", "aisleWidth", "sweep",
  "slopeDeg", "tiltDeg", "railing"] as const;

export const ModelOperation = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add_room"), levelId: Id, name: z.string().trim().min(1).max(80),
    programSpaceId: z.string().regex(/^[a-z0-9_-]{1,40}$/), outline: z.array(Point).min(3).max(24) }),
  z.object({ kind: z.literal("compose_room"), levelId: Id, name: z.string().trim().min(1).max(80),
    programSpaceId: z.string().regex(/^[a-z0-9_-]{1,40}$/), outline: z.array(Point).min(3).max(16),
    access: z.union([z.object({ openingId: Id }), z.object({ edge: z.number().int().min(0).max(15), width: Length.optional() })]),
    partitionThickness: Length.optional(),
    boundaryKind: z.enum(["solid", "glazed", "open"]).optional(),
    accessKind: z.enum(["door", "passage"]).optional() })
    .describe("Build missing partitions (solid, glazed, or open-passage zones), add or reuse a door/passage, and map a programmed room in one validated transaction. Choose the room outline and its access edge or an existing opening."),
  z.object({ kind: z.literal("develop_facade_zone"), wallIds: z.array(Id).min(1).max(12).optional(),
    side: FacadeSide.optional(), levelId: Id.optional(),
    treatment: FacadeSpec, material: Material.optional(), acknowledge: z.boolean().optional() })
    .describe("Apply one coordinated façade strategy to named exterior walls or a building side (front/rear/left/right) and optional levelId. Select reveal, infill, fins, bays or other façade fields and optional finish. Studio repeats the treatment at the existing bays."),
  z.object({ kind: z.literal("develop_entrance"), id: Id, wallId: Id.optional(), side: FacadeSide.optional(),
    openingId: Id.optional(), width: Length.optional(), height: Length.optional(),
    offsetFraction: z.number().min(0.15).max(0.85).optional(),
    canopyDepth: Length.optional(), canopyThickness: Length.optional(), postSize: z.number().min(0).max(2).optional(),
    ramp: z.boolean().optional(), material: Material.optional(), acknowledge: z.boolean().optional() })
    .describe("Develop a complete exterior entrance sequence (door, recessed surround, shelter canopy, columns, threshold pad, and optional ramp) on a named wall or exterior side."),
  z.object({ kind: z.literal("compose_double_height_space"), id: Id, fromLevelId: Id, toLevelId: Id.optional(),
    outline: z.array(Point).min(3).max(16), skylight: z.boolean().optional(), guardrail: z.boolean().optional(),
    label: z.string().trim().min(1).max(60).optional(), acknowledge: z.boolean().optional() })
    .describe("Carve a multi-storey atrium or double-height void through upper floor slabs with gallery balustrade and optional daylight skylight."),
  z.object({ kind: z.literal("add_connecting_bridge"), id: Id, label: z.string().trim().min(1).max(60).optional(),
    from: Point, to: Point, levelId: Id, width: Length, clearHeight: Length.optional(), thickness: Length.optional(),
    glazed: z.boolean().optional(), material: Material.optional() })
    .describe("Build an elevated walkway or glazed skybridge connecting two masses at a storey level."),
  z.object({ kind: z.literal("compose_architectural_assembly"), id: Id, system: AssemblySystem,
    wallIds: z.array(Id).min(1).max(16).optional(), side: FacadeSide.optional(), levelId: Id.optional(),
    outline: z.array(Point).min(3).max(24).optional(), standOff: Length.optional(), depth: Length.optional(),
    height: Length.optional(), bays: z.number().int().min(1).max(24).optional(), pattern: z.enum(SCREEN_PATTERNS).optional(),
    cellSize: Length.optional(), arch: z.enum(ARCH_SHAPES).optional(), material: Material.optional(),
    secondaryMaterial: Material.optional(), saveRecipe: z.boolean().optional(), acknowledge: z.boolean().optional() })
    .describe("Compose a complete multi-part architectural system (continuous-jaali, double-skin-envelope, courtyard-arcade, diagrid-exoskeleton, folded-plate-roof, sculptural-canopy, recessed-colonnade, or civic-forecourt) from walls, building side, or plan outline."),
  z.object({ kind: z.literal("add_screen_bays"), id: z.string().min(1).max(45), wallId: Id, pattern: z.enum(SCREEN_PATTERNS),
    standOff: Length, cellSize: Length, material: Material, thickness: Length.optional() })
    .describe("Fit a repeated external screen over the windows of one straight façade. Derive each panel from the window host. Leave doors and passages clear. Stand-off, cell size and thickness use model units."),
  z.object({ kind: z.literal("add_site_area"), name: z.string().trim().min(1).max(80),
    programSpaceId: z.string().regex(/^[a-z0-9_-]{1,40}$/), outline: z.array(Point).min(3).max(24), material: Material.optional() }),
  z.object({ kind: z.literal("plant_site_area"), id: z.string().min(1).max(45), siteAreaId: Id, along: z.enum(["x", "y"]),
    count: z.number().int().min(1).max(8), canopyDiameter: Length, height: Length, offsetFraction: z.number().min(0.1).max(0.9).optional() })
    .describe("Lay out a tree row within a mapped outdoor area. Choose the direction, canopy size and quantity. Studio fits the spacing and refuses placements that leave the outdoor boundary or overlap another tree."),
  z.object({
    kind: z.literal("add_wall"), id: Id.optional(), a: Point, b: Point, thickness: z.number().positive().max(2),
    height: Length, base: z.number().min(0).max(200).optional(), levelId: Id.optional(), glazed: z.boolean().optional(),
    curveOffset: z.number().finite().optional(),
  }),
  z.object({ kind: z.literal("set_wall_height"), wallId: Id, height: Length, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("move_wall_end"), wallId: Id, end: z.enum(["a", "b"]), to: Point, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("remove_wall"), wallId: Id, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("add_opening"), id: Id.optional(), wallId: Id, openingKind: z.enum(["door", "window", "passage"]), offset: z.number().min(0), width: Length, height: Length, sill: z.number().min(0),
    assembly: OpeningAssembly.optional(), recess: z.number().finite().optional(), swing: DoorSwing.optional(), paneGrid: PaneGrid.optional(), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("remove_opening"), openingId: Id }),
  z.object({ kind: z.literal("add_entry_canopy"), id: z.string().min(1).max(50), openingId: Id,
    width: z.number().positive().optional(), depth: z.number().positive(), thickness: z.number().positive(),
    height: z.number().positive().optional(), postSize: z.number().positive().optional(), material: Material.optional(),
  }).describe("Add an editable canopy aligned to a straight exterior door or passage. Width, depth, underside height above the storey, and optional post size use model units."),
  z.object({ kind: z.literal("add_roof_junction"), id: Id, roofId: Id, adjoiningId: Id, material: Material.optional() })
    .describe("Add editable flashing where a flat roof slab or solid canopy abuts a straight wall, or close a small vertical gap between overlapping solid covers. Identify both hosts by canonical ID."),
  z.object({ kind: z.literal("set_roof"), roofKind: z.enum(["none", "flat", "shed", "gable"]), pitchDeg: z.number().min(0).max(60),
    slopeAxis: z.enum(["x", "y"]).optional(), material: Material.optional(), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("set_roof_drainage"), routes: RoofDrainage.element.extend({ path: z.array(Point).min(2).max(16) }).array().max(16), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("set_element_material"), elementId: Id, material: Material, color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("set_surface_material"), surface: Surface, material: Material }),
  // Storeys
  z.object({ kind: z.literal("set_level_height"), levelId: Id, height: Length, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("add_level"), name: z.string().trim().min(1).max(60), height: Length.optional(), copyFromLevelId: Id.optional() }),
  z.object({ kind: z.literal("rename_level"), levelId: Id, name: z.string().trim().min(1).max(60) }),
  // Rooms, curves, openings, pergolas and stairs
  z.object({ kind: z.literal("move_room_vertex"), roomId: Id, index: z.number().int().min(0).max(399), to: Point, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("set_glazing"), wallId: Id.optional(), curveId: Id.optional(), glazed: z.boolean(), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("set_opening"), openingId: Id, openingKind: z.enum(["door", "window", "passage"]).optional(), offset: z.number().min(0).optional(), width: Length.optional(), height: Length.optional(), sill: z.number().min(0).optional(),
    assembly: OpeningAssembly.optional(), recess: z.number().finite().optional(), swing: DoorSwing.nullable().optional(), paneGrid: PaneGrid.nullable().optional(), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("extend_pergola"), pergolaId: Id, end: z.enum(["a", "b"]), by: z.number().min(-200).max(200), acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("connect_stair"), stairId: Id, fromLevelId: Id, toLevelId: Id, acknowledge: z.boolean().optional() }),
  z.object({ kind: z.literal("add_stair"), id: Id, name: z.string().trim().min(1).max(80), fromLevelId: Id,
    upperSlabId: Id, path: z.array(Point).min(2).max(24), width: Length,
    opening: z.array(Point).min(3).max(16).optional(), acknowledge: z.boolean().optional() })
    .describe("Place a native flight between adjacent levels. Provide a lower landing and an arrival in the upper void. Optionally provide the intended opening outline; the slab cut and flight succeed together or neither is saved."),
  z.object({ kind: z.literal("add_form"), form: FormSchema }),
  z.object({ kind: z.literal("add_assembly"), id: Id, label: z.string().trim().min(1).max(60), role: z.enum(ASSEMBLY_ROLES), parentId: Id.optional() }),
  z.object({ kind: z.literal("remove_form"), formId: Id, acknowledge: z.boolean().optional() }),
  z.object({
    kind: z.literal("set_form_parameter"), formId: Id,
    parameter: z.enum(["base", "width", "endWidth", "height", "endHeight", "repeat", "angle", "taper", "twist", "thickness", "profile_elevation"]),
    value: z.number().finite(), profileIndex: z.number().int().min(0).max(15).optional(), acknowledge: z.boolean().optional(),
  }),
  z.object({ kind: z.literal("move_form_point"), formId: Id, pointIndex: z.number().int().min(0).max(31), profileIndex: z.number().int().min(0).max(5).optional(), to: Point, acknowledge: z.boolean().optional() }),
  // Parametric architectural components: one named parameter at a time, re-validated as a whole.
  z.object({
    kind: z.literal("set_component"), formId: Id, field: z.enum(COMPONENT_FIELDS),
    value: z.number().finite().optional(), option: z.enum([...COMPONENT_CHOICES, ...ARCH_SHAPES] as [string, ...string[]]).optional(),
    flag: z.boolean().optional(), acknowledge: z.boolean().optional(),
  }),
  // The façade grammar: one choice at a time (opening heads, surrounds, sills, glazing, base, cornice, niches, joints, fins).
  z.object({
    kind: z.literal("set_facade"), facadeField: z.enum(FACADE_FIELDS), wallId: Id.optional(), option: z.string().max(40).optional(),
    value: z.number().finite().optional(), flag: z.boolean().optional(), acknowledge: z.boolean().optional(),
  }),
  // A named library element (a chhatri, a minaret, a portico), expanded into seated components.
  z.object({
    kind: z.literal("add_concept"), id: Id.optional(), concept: Id, name: z.string().trim().min(1).max(60).optional(),
    center: Point, size: z.number().positive().max(80).optional(), rotation: z.number().finite().optional(),
    // The instance's own extent where the element runs along a line or covers an area: an arcade's length, a plinth's width and depth.
    length: Length.optional(), width: Length.optional(), depth: Length.optional(),
    base: z.number().min(0).max(400).optional(), levelId: Id.optional(), restsOn: Id.optional(),
    option: z.enum([...COMPONENT_CHOICES, ...ARCH_SHAPES] as [string, ...string[]]).optional(),
  }),
  MassRecipe.extend({
    kind: z.literal("add_mass"),
    id: Id.optional(),
    outline: MassRecipe.shape.outline.optional(),
    bounds: MassBounds.optional(),
    courtyardInset: z.number().positive().max(20).optional(),
  }),
  z.object({ kind: z.literal("edit_mass"), massId: Id,
    changes: MassRecipe.partial().optional(),
    transform: z.object({ translate: Point.optional(), pivot: Point.optional(), rotationDeg: z.number().min(-360).max(360).optional(),
      planScale: z.number().min(0.25).max(4).optional() }).optional(),
    acknowledge: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("add_program"), key: Id, definitionKey: Id.optional(),
    label: z.string().trim().min(1).max(60).optional(), at: Point, offset: z.number().finite().optional(),
    rotation: z.number().finite().optional(), scale: z.number().positive().max(20).optional(),
    levelId: Id.optional(), instanced: z.boolean().optional(),
    definition: z.record(z.string(), z.unknown()).optional(),
    arguments: z.array(z.object({ name: Id, value: z.number().finite() })).max(8).optional(),
    linear: z.object({ step: Point, count: z.number().int().min(2).max(200) }).optional(),
    radial: z.object({ radius: z.number().min(0).max(200), step: z.number().finite(), count: z.number().int().min(2).max(200) }).optional(),
  }),
  z.object({
    kind: z.literal("set_program_variable"), instanceKey: Id.optional(), definitionKey: Id.optional(),
    variable: Id, value: z.number().finite(), acknowledge: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("set_render_settings"),
    lightingPreset: LightingPreset.optional(),
    sunAzimuthDeg: z.number().min(-180).max(360).optional(),
    sunElevationDeg: z.number().min(2).max(88).optional(),
    exposure: z.number().min(0.4).max(1.8).optional(),
    preferredView: z.string().trim().min(1).max(40).optional(),
    cameraComposition: CameraComposition.optional(),
  }),
  z.object({
    kind: z.literal("transform_form"),
    formId: Id,
    translate: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]).optional(),
    pivot: Point.optional(),
    rotationDeg: z.number().min(-360).max(360).optional(),
    scale: z.number().positive().max(10).optional(),
    mirror: z.enum(["x", "y"]).optional(),
    acknowledge: z.boolean().optional(),
  }).describe("Translate [dx, dy, dz], rotate about pivot, mirror across x/y, or uniformly scale an existing canonical form while keeping dependent stacked elements seated."),
  z.object({
    kind: z.literal("array_form"),
    formId: Id,
    mode: z.enum(["linear", "radial"]),
    count: z.number().int().min(2).max(120),
    step: z.tuple([z.number().finite(), z.number().finite(), z.number().finite().optional()]).optional(),
    center: Point.optional(),
    radius: z.number().min(0).max(200).optional(),
    stepDeg: z.number().finite().optional(),
    scaleStep: z.number().positive().max(2).optional(),
    asInstances: z.boolean().optional(),
    acknowledge: z.boolean().optional(),
  }).describe("Repeat any form in a deterministic linear or radial geometric array, either as lightweight instanced copies (default) or independent editable forms."),
  z.object({
    kind: z.literal("boolean_form"),
    formId: Id,
    operation: z.enum(["union", "difference", "intersection"]),
    cutterOutline: z.array(Point).min(3).max(64).optional(),
    toolFormId: Id.optional(),
    removeToolForm: z.boolean().optional(),
    acknowledge: z.boolean().optional(),
  }).describe("Clip one extrusion profile in plan. A cutterOutline edits the base profile before any taper or twist. A toolFormId uses straight extrusions. Intersection clips height, union requires equal vertical spans or identical profiles with contiguous spans, and difference needs a full-height cutter. Produces one connected profile."),
]);
export type ModelOperation = z.infer<typeof ModelOperation>;

export const OPERATION_KINDS = ModelOperation.options.map((option) => option.shape.kind.value);

/**
 * The flat shape a language model is asked to produce. Flat, because a discriminated union does not survive
 * the Gemini schema subset. Each entry is normalised into a ModelOperation below, which rejects anything malformed.
 */
export const WireOperation = z.object({
  kind: z.enum(OPERATION_KINDS as [string, ...string[]]),
  id: z.string().nullable().optional(),
  a: Point.nullable().optional(),
  b: Point.nullable().optional(),
  to: Point.nullable().optional(),
  end: z.enum(["a", "b"]).nullable().optional(),
  thickness: z.number().nullable().optional(),
  postSize: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  base: z.number().nullable().optional(),
  wallId: z.string().nullable().optional(),
  openingId: z.string().nullable().optional(),
  elementId: z.string().nullable().optional(),
  openingKind: z.enum(["door", "window", "passage"]).nullable().optional(),
  assembly: OpeningAssembly.nullable().optional(),
  swing: DoorSwing.nullable().optional(),
  paneGrid: PaneGrid.nullable().optional(),
  recess: z.number().nullable().optional(),
  offset: z.number().nullable().optional(),
  width: z.number().nullable().optional(),
  sill: z.number().nullable().optional(),
  roofKind: z.enum(["none", "flat", "shed", "gable"]).nullable().optional(),
  pitchDeg: z.number().nullable().optional(),
  slopeAxis: z.enum(["x", "y"]).nullable().optional(),
  material: z.enum(MATERIAL_NAMES as [string, ...string[]]).nullable().optional(),
  surface: Surface.nullable().optional(),
  levelId: z.string().nullable().optional(),
  name: z.string().nullable().optional(),
  copyFromLevelId: z.string().nullable().optional(),
  roomId: z.string().nullable().optional(),
  index: z.number().nullable().optional(),
  curveId: z.string().nullable().optional(),
  curveOffset: z.number().nullable().optional(),
  glazed: z.boolean().nullable().optional(),
  pergolaId: z.string().nullable().optional(),
  by: z.number().nullable().optional(),
  stairId: z.string().nullable().optional(),
  fromLevelId: z.string().nullable().optional(),
  toLevelId: z.string().nullable().optional(),
  upperSlabId: z.string().nullable().optional(),
  path: z.array(Point).min(2).max(24).nullable().optional(),
  opening: z.array(Point).min(3).max(16).nullable().optional(),
  routes: RoofDrainage.nullable().optional(),
  siteAreaId: z.string().nullable().optional(),
  along: z.enum(["perimeter", "edge", "path", "axis"]).nullable().optional(),
  canopyDiameter: z.number().nullable().optional(),
  massId: z.string().nullable().optional(),
  changes: z.object({
    plateStep: z.object({ scale: z.number().min(0.6).max(1.2), fromLevel: z.number().int().min(0).max(7).optional() }).optional(),
    facadeEdges: z.array(z.number().int().min(0).max(23)).min(1).max(24).optional(),
    entryEdge: z.number().int().min(0).max(23).optional(),
    roof: z.enum(["flat", "shed", "gable", "none"]).optional(),
    pitchDeg: z.number().min(0).max(45).optional(),
    height: z.number().positive().max(200).optional(),
  }).nullable().optional(),
  planScale: z.number().min(0.5).max(2).nullable().optional(),
  formKind: z.enum(["sweep", "loft", "revolve", "extrude", "mesh", "component"]).nullable().optional(),
  component: ComponentWire.nullable().optional(),
  rotation: z.number().nullable().optional(),
  field: z.enum(COMPONENT_FIELDS).nullable().optional(),
  facadeField: z.enum(FACADE_FIELDS).nullable().optional(),
  option: z.string().nullable().optional(),
  flag: z.boolean().nullable().optional(),
  role: z.enum([...new Set([...formRoles, ...ASSEMBLY_ROLES])] as [string, ...string[]]).nullable().optional(),
  spineCurve: z.enum(formCurveKinds).nullable().optional(),
  points: z.array(formPoint).max(24).nullable().optional(),
  profiles: z.array(formProfile).max(16).nullable().optional(),
  profileStages: loftProfileStages.nullable().optional(),
  profilePivot: Point.nullable().optional(),
  smooth: z.boolean().nullable().optional(),
  profile: z.array(z.tuple([z.number(), z.number()])).min(2).max(32).nullable().optional(),
  center: formPoint.nullable().optional(),
  angle: z.number().nullable().optional(),
  endWidth: z.number().nullable().optional(),
  endHeight: z.number().nullable().optional(),
  repeat: z.number().nullable().optional(),
  formId: z.string().nullable().optional(),
  parameter: z.enum(["base", "width", "endWidth", "height", "endHeight", "repeat", "angle", "taper", "twist", "thickness", "profile_elevation"]).nullable().optional(),
  value: z.number().nullable().optional(),
  profileIndex: z.number().nullable().optional(),
  pointIndex: z.number().nullable().optional(),
  concept: z.string().nullable().optional(),
  size: z.number().nullable().optional(),
  length: z.number().nullable().optional(),
  depth: z.number().nullable().optional(),
  restsOn: z.string().nullable().optional(),
  outline: z.array(Point).min(3).max(64).nullable().optional(),
  holes: z.array(z.array(Point).min(3).max(64)).max(16).nullable().optional(),
  programSpaceId: z.string().nullable().optional(),
  setback: z.number().nullable().optional(),
  roof: z.enum(["flat", "barrel", "shell", "none"]).nullable().optional(),
  rise: z.number().nullable().optional(),
  detached: z.boolean().nullable().optional(),
  bay: z.number().nullable().optional(),
  programKey: z.string().nullable().optional(),
  definitionKey: z.string().nullable().optional(),
  instanceKey: z.string().nullable().optional(),
  variable: z.string().nullable().optional(),
  at: Point.nullable().optional(),
  definition: Programs.shape.definitions.element.nullable().optional(),
  arguments: z.array(z.object({ name: Id, value: z.number().finite() })).max(16).nullable().optional(),
  parentId: z.string().nullable().optional(),
  plateStep: z.object({ scale: z.number().min(0.6).max(1.2), fromLevel: z.number().int().min(0).max(7).optional() }).nullable().optional(),
  facadeEdges: z.array(z.number().int().min(0).max(23)).min(1).max(24).nullable().optional(),
  entryEdge: z.number().int().min(0).max(23).nullable().optional(),
  window: z.enum(["none", "band", "punched", "curtain"]).nullable().optional(),
  roofFinish: z.enum(["flat", "shed", "gable", "none"]).nullable().optional(),
  topWallHeight: Length.nullable().optional(),
  slabThicknesses: z.array(Length).min(1).max(8).nullable().optional(),
  courtyard: z.object({ outline: z.array(Point).min(3).max(24) }).nullable().optional(),
  materialColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  vertices: z.array(z.tuple([z.number().finite(), z.number().finite(), z.number().finite()])).min(3).max(4000).nullable().optional(),
  faces: z.array(z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().nonnegative()])).min(1).max(8000).nullable().optional(),
  roofJunction: z.enum(["replace", "complement"]).nullable().optional(),
  scale: z.number().nullable().optional(),
  instanced: z.boolean().nullable().optional(),
  linearCount: z.number().int().nullable().optional(),
  linearStep: Point.nullable().optional(),
  radialRadius: z.number().nullable().optional(),
  radialStep: z.number().nullable().optional(),
  radialCount: z.number().int().nullable().optional(),
  lightingPreset: LightingPreset.nullable().optional(),
  sunAzimuthDeg: z.number().min(-180).max(360).nullable().optional(),
  sunElevationDeg: z.number().min(2).max(88).nullable().optional(),
  exposure: z.number().min(0.4).max(1.8).nullable().optional(),
  preferredView: z.string().max(40).nullable().optional(),
  cameraComposition: CameraComposition.nullable().optional(),
  side: FacadeSide.nullable().optional(),
  system: AssemblySystem.nullable().optional(),
  wallIds: z.array(Id).max(16).nullable().optional(),
  treatment: FacadeSpec.nullable().optional(),
  standOff: z.number().nullable().optional(),
  bays: z.number().int().nullable().optional(),
  pattern: z.enum(SCREEN_PATTERNS).nullable().optional(),
  cellSize: z.number().nullable().optional(),
  arch: z.enum(ARCH_SHAPES).nullable().optional(),
  secondaryMaterial: Material.nullable().optional(),
  saveRecipe: z.boolean().nullable().optional(),
  canopyDepth: z.number().nullable().optional(),
  canopyThickness: z.number().nullable().optional(),
  offsetFraction: z.number().nullable().optional(),
  ramp: z.boolean().nullable().optional(),
  skylight: z.boolean().nullable().optional(),
  guardrail: z.boolean().nullable().optional(),
  label: z.string().nullable().optional(),
  from: Point.nullable().optional(),
  clearHeight: z.number().nullable().optional(),
  bounds: MassBounds.nullable().optional(),
  courtyardInset: z.number().nullable().optional(),
  boundaryKind: z.enum(["solid", "glazed", "open"]).nullable().optional(),
  accessKind: z.enum(["door", "passage"]).nullable().optional(),
  partitionThickness: z.number().nullable().optional(),
  access: z.union([z.object({ openingId: Id }), z.object({ edge: z.number().int().min(0).max(15), width: Length.optional() })]).nullable().optional(),
  taper: z.number().nullable().optional(),
  twist: z.number().nullable().optional(),
  bevel: z.number().nullable().optional(),
  steps: z.number().int().nullable().optional(),
  section: z.array(formPoint).max(24).nullable().optional(),
  elevations: z.array(z.number()).max(24).nullable().optional(),
  startAngle: z.number().nullable().optional(),
  openEnds: z.boolean().nullable().optional(),
  clip: z.array(formClipPlane).max(6).nullable().optional(),
  instances: z.array(formInstance).max(1000).nullable().optional(),
  assemblyId: z.string().nullable().optional(),
  translate: z.tuple([z.number(), z.number(), z.number()]).nullable().optional(),
  pivot: Point.nullable().optional(),
  rotationDeg: z.number().nullable().optional(),
  mirror: z.enum(["x", "y"]).nullable().optional(),
  mode: z.enum(["linear", "radial"]).nullable().optional(),
  count: z.number().int().nullable().optional(),
  step: z.tuple([z.number(), z.number(), z.number().optional()]).nullable().optional(),
  radius: z.number().nullable().optional(),
  stepDeg: z.number().nullable().optional(),
  scaleStep: z.number().nullable().optional(),
  asInstances: z.boolean().nullable().optional(),
  operation: z.enum(["union", "difference", "intersection"]).nullable().optional(),
  cutterOutline: z.array(Point).max(64).nullable().optional(),
  toolFormId: z.string().nullable().optional(),
  removeToolForm: z.boolean().nullable().optional(),
  acknowledge: z.boolean().nullable().optional(),
});
export type WireOperation = z.infer<typeof WireOperation>;

export const OperationPlan = z.object({
  operations: z.array(WireOperation).max(12),
  summary: z.string().max(300),
  unsupported: z.array(z.string().max(200)).max(5),
});
export type OperationPlan = z.infer<typeof OperationPlan>;

const NUMERIC_STRING_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/** Coerce unambiguous formatting mistakes (numeric strings, 3-digit hex, 3-tuple center with omitted base). */
const NON_NUMERIC_STRING_KEYS = new Set([
  "id", "wallId", "openingId", "elementId", "formId", "levelId", "roomId", "stairId",
  "siteAreaId", "programSpaceId", "copyFromLevelId", "fromLevelId", "toLevelId",
  "pergolaId", "curveId", "restsOn", "assemblyId", "parentId", "roofId", "adjoiningId",
  "massId", "programKey", "definitionKey", "instanceKey", "variable", "toolFormId",
  "upperSlabId", "preferredView", "name", "label", "title", "concept", "option", "key",
  "wallIds", "focusElementIds", "reading",
]);

export function normaliseWireInput(raw: Record<string, unknown>, keepNullKeys: ReadonlySet<string> = new Set()): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    if (value === null) {
      if (keepNullKeys.has(key)) out[key] = null;
      continue;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      if ((key === "color" || key === "materialColor") && /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
        out[key] = `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase();
        continue;
      }
      if (!NON_NUMERIC_STRING_KEYS.has(key) && NUMERIC_STRING_RE.test(trimmed)) {
        const num = Number(trimmed);
        if (Number.isFinite(num)) { out[key] = num; continue; }
      }
      out[key] = trimmed;
      continue;
    }
    if (Array.isArray(value)) {
      out[key] = value.map((item) => item && typeof item === "object" && !Array.isArray(item)
        ? normaliseWireInput(item as Record<string, unknown>, keepNullKeys) : item);
      continue;
    }
    if (typeof value === "object") {
      out[key] = normaliseWireInput(value as Record<string, unknown>, keepNullKeys);
      continue;
    }
    out[key] = value;
  }
  if (Array.isArray(out.center) && out.center.length === 3 && out.center.every((n) => typeof n === "number" && Number.isFinite(n))) {
    const [x, y, z] = out.center as [number, number, number];
    if (out.base === undefined) {
      out.center = [x, y];
      out.base = z;
    } else if (typeof out.base === "number" && Math.abs(out.base - z) < 1e-6) {
      out.center = [x, y];
    }
  }
  return out;
}

/** Drops null fields and checks the result against the discriminated union. Returns the reason on failure. */
export function normaliseOperation(wire: WireOperation): { ok: true; operation: ModelOperation } | { ok: false; message: string } {
  wire = normaliseWireInput(wire as Record<string, unknown>, new Set(wire.kind === "set_opening" ? ["swing", "paneGrid"] : ["swing"])) as WireOperation;
  if (wire.kind === "add_form") {
    const common = {
      id: wire.id, label: wire.name, role: wire.role, base: wire.base ?? (wire.restsOn ? 0 : undefined),
      ...(wire.levelId ? { levelId: wire.levelId } : {}), provenance: "inferred",
      ...(wire.restsOn ? { restsOn: wire.restsOn } : {}),
      ...(wire.assemblyId ? { assemblyId: wire.assemblyId } : {}),
      ...(wire.roofJunction ? { roofJunction: wire.roofJunction } : {}),
      ...(wire.clip?.length ? { clip: wire.clip } : {}),
      ...(wire.instances?.length ? { instances: wire.instances } : {}),
    };
    let candidate: unknown;
    if (wire.formKind === "sweep") candidate = {
      ...common, kind: "sweep", spine: { curve: wire.spineCurve, points: wire.points },
      width: wire.width, ...(wire.endWidth != null ? { endWidth: wire.endWidth } : {}), height: wire.height,
      ...(wire.endHeight != null ? { endHeight: wire.endHeight } : {}), ...(wire.repeat != null ? { repeat: wire.repeat } : {}),
      ...(wire.section?.length ? { section: wire.section } : {}),
      ...(wire.elevations?.length ? { elevations: wire.elevations } : {}),
      ...(wire.twist != null ? { twist: wire.twist } : {}),
    };
    else if (wire.formKind === "loft") {
      const resolved = resolveLoftProfiles(wire);
      if (resolved.error) return { ok: false, message: `add_form: ${resolved.error}` };
      candidate = {
        ...common, kind: "loft", profiles: resolved.profiles, smooth: wire.smooth ?? undefined,
        ...(wire.thickness != null ? { thickness: wire.thickness } : {}),
        ...(wire.openEnds != null ? { openEnds: wire.openEnds } : {}),
      };
    }
    else if (wire.formKind === "revolve") candidate = {
      ...common, kind: "revolve", center: wire.center, profile: wire.profile, angle: wire.angle,
      ...(wire.startAngle != null ? { startAngle: wire.startAngle } : {}),
      ...(wire.thickness != null ? { thickness: wire.thickness } : {}),
    };
    else if (wire.formKind === "extrude") candidate = {
      ...common, kind: "extrude", outline: wire.outline, holes: wire.holes ?? undefined, height: wire.height,
      ...(wire.taper != null ? { taper: wire.taper } : {}),
      ...(wire.twist != null ? { twist: wire.twist } : {}),
      ...(wire.thickness != null ? { thickness: wire.thickness } : {}),
      ...(wire.bevel != null ? { bevel: wire.bevel } : {}),
      ...(wire.steps != null ? { steps: wire.steps } : {}),
    };
    else if (wire.formKind === "mesh") {
      candidate = { ...common, kind: "mesh", vertices: wire.vertices, indices: wire.faces?.flat() };
    }
    else if (wire.formKind === "component") {
      if (!wire.component) return { ok: false, message: "add_form: a component needs its parameters" };
      const component = componentFromWire(wire.component);
      if (!component.ok) return { ok: false, message: `add_form: ${component.message}` };
      candidate = { ...common, kind: "component", center: wire.center, rotation: wire.rotation ?? 0, component: component.spec, provenance: "proposed" };
    }
    else return { ok: false, message: "add_form: formKind must be sweep, loft, revolve, extrude, mesh or component" };
    const form = FormSchema.safeParse(candidate);
    if (!form.success) return { ok: false, message: `add_form: ${form.error.issues[0]?.message ?? "malformed form"}` };
    const parsed = ModelOperation.safeParse({ kind: "add_form", form: form.data });
    if (!parsed.success) return { ok: false, message: `add_form: ${parsed.error.issues[0]?.message ?? "malformed form"}` };
    return { ok: true, operation: parsed.data };
  }
  if (wire.kind === "add_program") {
    const candidate = {
      kind: "add_program",
      key: wire.programKey ?? wire.id,
      ...(wire.definitionKey ? { definitionKey: wire.definitionKey } : {}),
      ...(wire.definition ? { definition: wire.definition } : {}),
      ...(wire.name ? { label: wire.name } : {}),
      at: wire.at ?? wire.center ?? wire.a,
      ...(wire.base != null ? { offset: wire.base } : wire.offset != null ? { offset: wire.offset } : {}),
      ...(wire.rotation != null ? { rotation: wire.rotation } : {}),
      ...(wire.scale != null ? { scale: wire.scale } : {}),
      ...(wire.levelId ? { levelId: wire.levelId } : {}),
      ...(wire.instanced != null ? { instanced: wire.instanced } : {}),
      ...(wire.linearCount != null && wire.linearStep ? { linear: { count: wire.linearCount, step: wire.linearStep } } : {}),
      ...(wire.radialCount != null && wire.radialStep != null && wire.radialRadius != null
        ? { radial: { count: wire.radialCount, step: wire.radialStep, radius: wire.radialRadius } } : {}),
      ...(wire.arguments?.length ? { arguments: wire.arguments } : wire.variable && wire.value != null ? { arguments: [{ name: wire.variable, value: wire.value }] } : {}),
    };
    const parsed = ModelOperation.safeParse(candidate);
    if (!parsed.success) return { ok: false, message: `add_program: ${parsed.error.issues[0]?.message ?? "malformed"}` };
    return { ok: true, operation: parsed.data };
  }
  const present = Object.fromEntries(Object.entries(wire).filter(([key, value]) =>
    value != null || (value === null && wire.kind === "set_opening" && key === "paneGrid")));
  const parsed = ModelOperation.safeParse(present);
  if (!parsed.success) return { ok: false, message: `${wire.kind}: ${parsed.error.issues[0]?.message ?? "malformed"}` };
  return { ok: true, operation: parsed.data };
}

export type OperationRefusal = { index: number; message: string; needsConfirmation: boolean; elementIds: string[] };
export type AppliedOperation = { index: number; kind: ModelOperation["kind"]; summary: string; targets: string[] };
export type OperationResult =
  | { ok: true; model: Geometry; applied: AppliedOperation[] }
  | { ok: false; refusals: OperationRefusal[] };

type Step =
  | { ok: true; model: Geometry; targets: string[]; summary: string }
  | { ok: false; message: string; needsConfirmation?: boolean; elementIds?: string[] };

const ELEMENT_LISTS = ["walls", "slabs", "stairs", "pergolas", "columns", "forms"] as const;
type P = [number, number];
const near = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;
const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** A changed model whose targets are exactly what changed: used by operations that move many elements by rule. */
function changed(model: Geometry, next: Geometry, summary: string): Step {
  return { ok: true, model: next, targets: changedTargets(model, next), summary };
}

/** Refuses when any of these elements was confirmed before the plan started, unless the user agreed. */
function refuseAnyConfirmed(origin: Geometry, ids: string[], acknowledge: boolean | undefined): Step | null {
  const hit = ids.filter((id) => isConfirmed(origin, id));
  if (hit.length && !acknowledge) {
    return { ok: false, message: `This changes confirmed architecture (${hit.slice(0, 3).join(", ")}${hit.length > 3 ? "…" : ""}). Confirm the change.`, needsConfirmation: true, elementIds: hit };
  }
  return null;
}

const wallOn = (wall: Geometry["walls"][number], level: { id: string; base: number }) =>
  wall.levelId ? wall.levelId === level.id : same(wall.base ?? 0, level.base);

function elementIds(model: Geometry): string[] {
  return ELEMENT_LISTS.flatMap((key) => ((model[key] as { id: string }[] | undefined) ?? []).map((item) => item.id));
}


function replaceForm(model: Geometry, formId: string, candidate: unknown, summary: string,
  guard: { origin: Geometry; acknowledge?: boolean; provenance: "confirmed" | "proposed" }): Step {
  const parsed = FormSchema.safeParse(candidate);
  if (!parsed.success) return { ok: false, message: `The form would be invalid: ${parsed.error.issues[0]?.message ?? "check its parameters"}.` };
  const form: ParametricForm = { ...parsed.data, provenance: guard.provenance };
  const next = structuredClone(model);
  const stacked = restack((next.forms ?? []).map((item) => item.id === formId ? form : item), [formId]);
  next.forms = stacked.forms;
  const blocked = refuseAnyConfirmed(guard.origin, stacked.moved, guard.acknowledge);
  if (blocked) return blocked;
  // Forms resting on this one move with it; they are part of the change, so the guard allows them.
  return { ok: true, model: next, targets: [formId, ...stacked.moved], summary: stacked.moved.length
    ? `${summary} ${stacked.moved.length} supported element${stacked.moved.length === 1 ? "" : "s"} moved to stay seated.` : summary };
}

function nextId(taken: string[], prefix: string) {
  let n = taken.length + 1;
  while (taken.includes(`${prefix}-${n}`)) n += 1;
  return `${prefix}-${n}`;
}

/** Protection applies to architecture confirmed before the plan started, not to walls the plan itself creates. */
function refuseConfirmed(origin: Geometry, id: string, acknowledge: boolean | undefined): Step | null {
  if (isConfirmed(origin, id) && !acknowledge) {
    return { ok: false, message: `${id} is confirmed. Confirm the change to replace it.`, needsConfirmation: true, elementIds: [id] };
  }
  return null;
}

function viaEdit(model: Geometry, edit: Parameters<typeof applyEdit>[1], targets: string[], summary: string): Step {
  const result = applyEdit(model, edit);
  if (!result.ok) return { ok: false, message: result.message };
  return { ok: true, model: result.model, targets, summary };
}

function applyOne(model: Geometry, op: ModelOperation, origin: Geometry, provenance: "confirmed" | "proposed"): Step {
  switch (op.kind) {
    case "add_site_area": {
      if (model.rooms?.some((room) => room.programSpaceId === op.programSpaceId) || !siteAreaFits(model, op.programSpaceId, op.outline)) {
        return { ok: false, message: "The site area needs an open-air outline that does not overlap occupied or already mapped areas." };
      }
      const id = nextId(elementIds(model), "site-area");
      return { ok: true, targets: [id], summary: `Mapped open-air area ${op.name}.`, model: { ...model,
        slabs: [...(model.slabs ?? []), { id, spaceId: op.programSpaceId, label: op.name, outline: op.outline,
          role: "site", base: 0, thickness: 0.08 / METRES_PER[model.units], provenance }],
        ...(op.material ? { elementMaterials: [...(model.elementMaterials ?? []), { elementId: id, material: op.material, color: materialColour(op.material) }] } : {}) } };
    }
    case "plant_site_area": {
      const site = model.slabs?.find((slab) => slab.id === op.siteAreaId && slab.role === "site");
      const metre = 1 / METRES_PER[model.units];
      const radius = op.canopyDiameter / 2;
      if (!site || radius < 0.5 * metre || radius > 7 * metre || op.height < 1.5 * metre || op.height > 25 * metre ||
          (model.forms?.length ?? 0) + op.count > 160) {
        return { ok: false, message: "Choose a mapped outdoor area and tree sizes within the landscape component limits." };
      }
      const axis = op.along === "x" ? 0 : 1;
      const lo = Math.min(...site.outline.map((p) => p[axis])) + radius;
      const hi = Math.max(...site.outline.map((p) => p[axis])) - radius;
      const depths = site.outline.map((p) => p[1 - axis]);
      const side = Math.min(...depths) + (Math.max(...depths) - Math.min(...depths)) * (op.offsetFraction ?? 0.5);
      const existing = model.forms?.flatMap((form) => form.kind === "component" && form.component.type === "landscape" &&
        form.component.shape === "tree" && Math.abs(form.base - site.base) < 0.05 * metre ?
        [{ center: form.center, radius: form.component.radius ?? (form.component.width ?? 2.5 * metre) / 2 }] : []) ?? [];
      const ids = new Set(elementIds(model));
      if (hi < lo || hi - lo < (op.count - 1) * (2 * radius + 0.25 * metre)) {
        return { ok: false, message: "The site does not fit that many canopies. Reduce quantity or canopy size, or change the row direction." };
      }
      const forms: ParametricForm[] = [];
      for (let i = 0; i < op.count; i++) {
        const along = op.count === 1 ? (lo + hi) / 2 : lo + (hi - lo) * i / (op.count - 1);
        const center: P = axis === 0 ? [along, side] : [side, along];
        const crown: P[] = Array.from({ length: 12 }, (_, j) => {
          const angle = j * Math.PI / 6;
          return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
        });
        const id = `${op.id}-${i + 1}`;
        if (ids.has(id) || crown.some((point, j) => !segmentInsideRing(point, crown[(j + 1) % crown.length], site.outline, 0.01 * metre, site.holes)) ||
            existing.some((tree) => Math.hypot(tree.center[0] - center[0], tree.center[1] - center[1]) < tree.radius + radius) ||
            model.slabs?.some((slab) => !slab.role && Math.abs(slab.base - site.base) < 0.05 * metre && roomOverlap(crown, slab.outline, slab.holes) > 0.01 * metre ** 2)) {
          return { ok: false, message: `Tree ${i + 1} would cross an occupied plate, site boundary, existing canopy or element ID. Adjust the row offset or canopy dimensions.` };
        }
        forms.push({ id, label: `Site tree ${i + 1}`, role: "landscape", kind: "component", provenance, center, base: site.base,
          rotation: 0, component: { type: "landscape", shape: "tree", radius, width: op.canopyDiameter, height: op.height } });
      }
      return { ok: true, targets: [site.id, ...forms.map(({ id }) => id)], summary: `Planted ${forms.length} trees inside ${site.label}.`,
        model: { ...model, forms: [...(model.forms ?? []), ...forms] } };
    }
    case "add_room": {
      const boundary = roomBoundary(model, op.levelId, op.outline);
      if (!boundary) return { ok: false, message: "The room needs a floor plate and a continuous wall boundary on its storey." };
      const rooms = model.rooms ?? [];
      const overlapTolerance = (0.1 / METRES_PER[model.units]) ** 2;
      if (model.slabs?.some((slab) => slab.role === "site" && slab.spaceId === op.programSpaceId) || rooms.some((room) => room.programSpaceId === op.programSpaceId ||
        (room.levelId === op.levelId && room.outline && roomOverlap(room.outline, op.outline) > overlapTolerance))) {
        return { ok: false, message: "The room duplicates a program space or overlaps a previously mapped room." };
      }
      const id = nextId(rooms.map((room) => room.id), "room");
      return { ok: true, targets: [id], summary: `Mapped enclosed room ${op.name}.`, model: { ...model, rooms: [...rooms, {
        id, label: op.name, programSpaceId: op.programSpaceId, outline: op.outline, levelId: op.levelId,
        wallIds: boundary.wallIds, slabId: boundary.slabId, provenance: "proposed",
      }] } };
    }
    case "compose_room": {
      const level = model.levels?.find(({ id }) => id === op.levelId);
      const enclosure = roomEnclosure(model, op.levelId, op.outline);
      const metre = 1 / METRES_PER[model.units];
      const thickness = op.partitionThickness ?? 0.15 * metre;
      if (!level || !enclosure || thickness < 0.08 * metre || thickness > 0.45 * metre || enclosure.gaps.length > 16) {
        return { ok: false, message: "Use a simple room outline on one occupied floor plate and a partition thickness of 0.08–0.45 m in model units." };
      }
      const operations: ModelOperation[] = [];
      const access = op.access;
      if ("edge" in access && !enclosure.gaps.some(({ edge }) => edge === access.edge)) {
        return { ok: false, message: "Choose a new partition edge for access, or identify an existing door or passage on the room boundary." };
      }
      if ("openingId" in access) {
        const portal = model.openings.find(({ id }) => id === access.openingId);
        const wall = portal && model.walls.find(({ id }) => id === portal.wallId);
        const path = wall && wallPath(wall, model.units);
        const tolerance = 0.05 * metre;
        const inBoundary = path && portal && op.outline.some((a, i) => {
          const b = op.outline[(i + 1) % op.outline.length];
          return [portal.offset, portal.offset + portal.width].every((offset) => distanceToSegment(path.frame(offset / path.length).point, a, b) < tolerance);
        });
        if (!portal || portal.kind === "window" || !wall || !enclosure.wallIds.includes(wall.id) || !inBoundary) {
          return { ok: false, message: "The specified door or passage must belong to the selected room perimeter." };
        }
      }
      const accessGap = "edge" in access ? enclosure.gaps.filter(({ edge }) => edge === access.edge)
        .sort((a, b) => Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) - Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]))[0] : undefined;
      const ids = elementIds(model);
      for (const gap of enclosure.gaps) {
        const id = nextId(ids, "room-partition"); ids.push(id);
        operations.push({
          kind: "add_wall",
          id,
          a: gap.a,
          b: gap.b,
          levelId: level.id,
          thickness,
          height: level.height,
          ...(op.boundaryKind === "glazed" ? { glazed: true } : {}),
        });
        const length = Math.hypot(gap.b[0] - gap.a[0], gap.b[1] - gap.a[1]);
        if (gap === accessGap && "edge" in access) {
          const width = access.width ?? 0.95 * metre;
          if (length < width + 0.3 * metre || level.height < 2.2 * metre) {
            return { ok: false, message: "The new access edge needs room for a centred door and at least 0.15 m of wall on either side." };
          }
          const openingKind = op.accessKind ?? "door";
          operations.push({
            kind: "add_opening",
            wallId: id,
            openingKind,
            offset: (length - width) / 2,
            width,
            height: 2.1 * metre,
            sill: 0,
            assembly: openingKind === "passage" ? "open" : "solid",
          });
        } else if (op.boundaryKind === "open" && length >= 1.2 * metre && level.height >= 2.2 * metre) {
          operations.push({
            kind: "add_opening",
            wallId: id,
            openingKind: "passage",
            offset: 0.15 * metre,
            width: length - 0.3 * metre,
            height: Math.max(2.1 * metre, level.height - 0.25 * metre),
            sill: 0,
            assembly: "open",
          });
        }
      }
      operations.push({ kind: "add_room", levelId: op.levelId, name: op.name, programSpaceId: op.programSpaceId, outline: op.outline });
      const built = applyOperations(model, operations, { provenance });
      if (!built.ok) return { ok: false, message: built.refusals[0].message };
      return { ok: true, model: { ...built.model, revision: model.revision }, targets: built.applied.flatMap(({ targets }) => targets),
        summary: `Composed ${op.name} with ${enclosure.gaps.length} new partition segments and a modelled entrance.` };
    }
    case "add_wall": {
      const length = Math.hypot(op.b[0] - op.a[0], op.b[1] - op.a[1]);
      if (length * METRES_PER[model.units] < 0.05) return { ok: false, message: "A new wall must be longer than 5 cm." };
      const level = model.levels?.find((item) => item.id === op.levelId);
      if (op.levelId && !level) return { ok: false, message: `No storey ${op.levelId}.` };
      const id = op.id ?? nextId(elementIds(model), "wall");
      if (elementIds(model).includes(id)) return { ok: false, message: `${id} is already used.` };
      const next = structuredClone(model);
      next.walls.push({ id, a: op.a, b: op.b, thickness: op.thickness, height: op.height, base: op.base ?? level?.base,
        levelId: level?.id, curveOffset: op.curveOffset, glazed: op.glazed, provenance });
      return { ok: true, model: next, targets: [id], summary: `Added wall ${id}.` };
    }
    case "set_wall_height": {
      const blocked = refuseConfirmed(origin, op.wallId, op.acknowledge);
      if (blocked) return blocked;
      return viaEdit(model, { kind: "set_wall_height", wallId: op.wallId, height: op.height, acknowledge: true }, [op.wallId], `Set wall ${op.wallId} to ${op.height} high.`);
    }
    case "move_wall_end": {
      const blocked = refuseConfirmed(origin, op.wallId, op.acknowledge);
      if (blocked) return blocked;
      return viaEdit(model, { kind: "move_wall_end", wallId: op.wallId, end: op.end, to: op.to, acknowledge: true }, [op.wallId], `Moved the ${op.end === "a" ? "start" : "end"} of wall ${op.wallId}.`);
    }
    case "remove_wall": {
      const wall = model.walls.find((item) => item.id === op.wallId);
      if (!wall) return { ok: false, message: `No wall ${op.wallId}.` };
      const blocked = refuseConfirmed(origin, op.wallId, op.acknowledge);
      if (blocked) return blocked;
      const openings = model.openings.filter((item) => item.wallId === op.wallId).map((item) => item.id);
      const rooms = (model.rooms ?? []).filter((room) => room.wallIds.includes(op.wallId)).map((room) => room.id);
      return viaEdit(model, { kind: "remove_element", elementId: op.wallId, acknowledge: true }, [op.wallId, ...openings, ...rooms], `Removed wall ${op.wallId}.`);
    }
    case "add_opening": {
      const wall = model.walls.find((item) => item.id === op.wallId);
      if (!wall) return { ok: false, message: `No wall ${op.wallId}.` };
      const blocked = refuseConfirmed(origin, op.wallId, op.acknowledge);
      if (blocked) return blocked;
      const length = wallPath(wall, model.units).length;
      if (op.offset + op.width > length + 1e-9) return { ok: false, message: `The opening is longer than wall ${op.wallId}.` };
      if (op.sill + op.height > wall.height + 1e-9) return { ok: false, message: `The opening is taller than wall ${op.wallId}.` };
      const clash = model.openings.some((item) => item.wallId === op.wallId && op.offset < item.offset + item.width && item.offset < op.offset + op.width);
      if (clash) return { ok: false, message: `An opening already occupies that place on wall ${op.wallId}.` };
      const id = op.id ?? nextId(model.openings.map((item) => item.id), "opening");
      if (model.openings.some((item) => item.id === id)) return { ok: false, message: `${id} is already used.` };
      const next = structuredClone(model);
      next.openings.push({ id, wallId: op.wallId, kind: op.openingKind, offset: op.offset, width: op.width, height: op.height, sill: op.sill, levelId: wall.levelId,
        paneGrid: op.openingKind === "window" ? op.paneGrid : undefined,
        assembly: op.assembly, recess: op.recess, swing: op.openingKind === "door" ? op.swing : undefined });
      return { ok: true, model: next, targets: [wall.id, id], summary: `Added a ${op.openingKind} to wall ${op.wallId}.` };
    }
    case "remove_opening": {
      if (!model.openings.some((item) => item.id === op.openingId)) return { ok: false, message: `No opening ${op.openingId}.` };
      const next = structuredClone(model);
      next.openings = next.openings.filter((item) => item.id !== op.openingId);
      return { ok: true, model: next, targets: [op.openingId], summary: `Removed opening ${op.openingId}.` };
    }
    case "add_entry_canopy": {
      const portal = model.openings.find(({ id }) => id === op.openingId);
      const wall = model.walls.find(({ id }) => id === portal?.wallId);
      const outside = wall && !wall.curveOffset ? exteriorSide(wall, model) : 0;
      if (!portal || portal.kind === "window" || !wall || !outside) {
        return { ok: false, message: "Choose a door or passage on a straight exterior wall." };
      }
      const metre = 1 / METRES_PER[model.units];
      const path = wallPath(wall, model.units);
      const mid = portal.offset + portal.width / 2;
      const span = op.width ?? portal.width + 1.2 * metre;
      const underside = op.height ?? portal.height + portal.sill + 0.22 * metre;
      const post = op.postSize ?? 0;
      if (span < portal.width + (post ? 2 * post + 0.3 * metre : 0.2 * metre) || mid - span / 2 < 0 || mid + span / 2 > path.length ||
          underside < portal.height + portal.sill + 0.1 * metre || underside + op.thickness > wall.height ||
          op.depth < Math.max(0.6 * metre, 3 * post) || op.depth > 10 * metre || op.thickness > 0.8 * metre || post > 0.6 * metre) {
        return { ok: false, message: "Fit the canopy to its host wall, keep it above the opening and preserve clear space between the posts." };
      }
      const { point, tangent } = path.frame(mid / path.length);
      const at = (x: number, y: number): P => [point[0] + tangent.x * x + outside * tangent.y * y,
        point[1] + tangent.y * x - outside * tangent.x * y];
      const rect = (left: number, right: number, back: number, front: number) => [at(left, back), at(right, back), at(right, front), at(left, front)];
      const base = wall.base ?? 0, front = wall.thickness / 2 + op.depth;
      const roofId = `${op.id}-cover`;
      const columns = post ? [0, 1].map((side): ParametricForm => {
        const left = side ? span / 2 - post : -span / 2;
        return { id: `${op.id}-post-${side + 1}`, label: `Entry canopy post ${side + 1}`, kind: "extrude", role: "colonnade",
          base, levelId: wall.levelId, provenance, assemblyId: op.id, height: underside, outline: rect(left, left + post, front - 2 * post, front - post) };
      }) : [];
      const forms: ParametricForm[] = [{ id: roofId, label: "Entry canopy cover", kind: "extrude", role: "canopy", base: base + underside,
        ...(columns[0] ? { restsOn: columns[0].id } : {}),
        provenance, assemblyId: op.id, height: op.thickness, outline: rect(-span / 2, span / 2, 0, front) }, ...columns];
      const ids = [op.id, ...forms.map(({ id }) => id)];
      const existing = new Set([...elementIds(model), ...model.openings.map(({ id }) => id), ...(model.assemblies ?? []).map(({ id }) => id)]);
      if (ids.some((id) => existing.has(id)) || (model.forms?.length ?? 0) + forms.length > 160) {
        return { ok: false, message: "Choose a unique entry canopy id within the model's component limits." };
      }
      const material = op.material ?? "metal";
      const next: Geometry = { ...model, forms: [...(model.forms ?? []), ...forms],
        assemblies: [...(model.assemblies ?? []), { id: op.id, label: "Entry canopy", role: "circulation" }],
        elementMaterials: [...(model.elementMaterials ?? []), ...forms.map(({ id }) => ({ elementId: id, material, color: materialColour(material) }))] };
      return { ok: true, model: next, targets: [portal.id, ...ids], summary: `Added an editable canopy at opening ${portal.id}.` };
    }
    case "add_roof_junction": {
      const metre = 1 / METRES_PER[model.units];
      const cover = (id: string) => {
        const slab = model.slabs?.find((item) => item.id === id && item.role === "roof" && !item.holes?.length);
        if (slab) return { outline: slab.outline, low: slab.base - slab.thickness, high: slab.base, levelId: slab.levelId };
        const form = model.forms?.find((item) => item.id === id);
        if (form?.kind === "extrude" && (form.role === "canopy" || form.role === "roof") && !form.holes?.length &&
            !form.instances?.length && !form.clip?.length && !form.roofJunction && !form.taper && !form.twist && !form.thickness && !form.bevel && !form.steps) {
          return { outline: form.outline, low: form.base, high: form.base + form.height, levelId: form.levelId };
        }
      };
      const roof = cover(op.roofId);
      if (!roof || elementIds(model).includes(op.id) || model.assemblies?.some(({ id }) => id === op.id) ||
          model.openings.some(({ id }) => id === op.id) || (model.forms?.length ?? 0) >= 160) {
        return { ok: false, message: "Choose a solid flat roof or canopy host and a new junction ID within the model limits." };
      }
      const wall = model.walls.find(({ id }) => id === op.adjoiningId);
      let outline: P[], base: number, height: number;
      if (wall && !wall.curveOffset) {
        const edge = roof.outline.map((a, i) => [a, roof.outline[(i + 1) % roof.outline.length]] as const)
          .find(([a, b]) => [a, b].every((p) => distanceToSegment(p, wall.a, wall.b) <= 0.015 * metre));
        const upstand = 0.18 * metre;
        if (!edge || roof.high < (wall.base ?? 0) || roof.high + upstand > (wall.base ?? 0) + wall.height ||
            model.openings.some((opening) => opening.wallId === wall.id && (wall.base ?? 0) + opening.sill + opening.height > roof.high &&
              (wall.base ?? 0) + opening.sill < roof.high + upstand)) {
          return { ok: false, message: "Select a straight abutment above the opening heads with room for an upstand." };
        }
        const [a, b] = edge;
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const normal: P = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
        const sign = Math.sign(roof.outline.reduce((sum, p, i, ring) => {
          const q = ring[(i + 1) % ring.length];
          return sum + p[0] * q[1] - q[0] * p[1];
        }, 0));
        const offset = (p: P, run: number): P => [p[0] + normal[0] * sign * run, p[1] + normal[1] * sign * run];
        outline = [offset(a, wall.thickness / 2 - 0.025 * metre), offset(b, wall.thickness / 2 - 0.025 * metre),
          offset(b, wall.thickness / 2 + 0.11 * metre), offset(a, wall.thickness / 2 + 0.11 * metre)];
        base = roof.high - 0.015 * metre;
        height = upstand + 0.015 * metre;
      } else {
        const adjoining = cover(op.adjoiningId);
        if (!adjoining) return { ok: false, message: "Choose a straight adjoining wall or a second solid roof or canopy." };
        const [low, high] = roof.high <= adjoining.high ? [roof, adjoining] : [adjoining, roof];
        const gap = high.low - low.high;
        const overlap = polygon.intersection([low.outline], [high.outline]);
        if (gap <= 0.005 * metre || gap > 0.45 * metre || overlap.length !== 1 || overlap[0].length !== 1 ||
            Math.abs(polygonArea(overlap[0][0])) < 0.04 * metre ** 2) {
          return { ok: false, message: "Choose overlapping covers with one continuous junction and a small vertical gap." };
        }
        outline = overlap[0][0].slice(0, -1);
        base = low.high - 0.01 * metre;
        height = gap + 0.02 * metre;
      }
      const parsed = FormSchema.safeParse({ id: op.id, kind: "extrude", role: "roof", label: "Roof junction flashing", outline,
        base, height, levelId: roof.levelId, provenance, roofJunction: { roofId: op.roofId, adjoiningId: op.adjoiningId } });
      if (!parsed.success) return { ok: false, message: "The junction exceeds the editable roof form limits." };
      const material = op.material ?? "metal";
      return { ok: true, targets: [op.roofId, op.adjoiningId, op.id], summary: `Added editable flashing at ${op.roofId} and ${op.adjoiningId}.`, model: {
        ...model, forms: [...(model.forms ?? []), parsed.data], elementMaterials: [...(model.elementMaterials ?? []),
          { elementId: op.id, material, color: materialColour(material) }],
      } };
    }
    case "set_roof_drainage": {
      if ((origin.roof.provenance === "confirmed" || origin.roof.provenance === "observed") && !op.acknowledge) {
        return { ok: false, message: "Confirm the change to protected roof drainage first.", needsConfirmation: true, elementIds: ["roof"] };
      }
      if (model.roof.kind === "none") return { ok: false, message: "Add a native roof before assigning its drainage routes." };
      const outline = model.roof.outline ?? model.floor;
      const edgeDistance = (p: P) => Math.min(...outline.map((a, i) => distanceToSegment(p, a, outline[(i + 1) % outline.length])));
      const tolerance = 0.15 / METRES_PER[model.units];
      for (const { label, path } of op.routes) {
        if (edgeDistance(path.at(-1)!) > tolerance || path.slice(1).some((point, i) =>
          near(path[i], point) || !segmentInsideRing(path[i], point, outline, tolerance, model.roof.holes))) {
          return { ok: false, message: `${label} needs a continuous path on the roof ending at a perimeter outlet.` };
        }
      }
      return { ok: true, model: { ...model, roof: { ...model.roof, drainage: op.routes } }, targets: ["roof"], summary: "Updated the roof drainage intent." };
    }
    case "set_roof": {
      if (origin.roof.provenance === "confirmed" && !op.acknowledge) {
        return { ok: false, message: "The roof was confirmed. Confirm the change before replacing it.", needsConfirmation: true, elementIds: ["roof"] };
      }
      if (op.roofKind !== "none" && model.forms?.some(isRoofReplacement)) {
        return { ok: false, message: "Remove the parametric roof or edit that form before setting a standard roof." };
      }
      const next = structuredClone(model);
      const plates = (model.slabs ?? []).filter((item) => item.role === "roof" && item.spaceId === "roof");
      const ids = plates.map(({ id }) => id);
      const blocked = refuseAnyConfirmed(origin, ids, op.acknowledge);
      if (blocked) return blocked;
      if (op.roofKind !== "flat" && ids.length) {
        const removed = new Set(ids);
        next.slabs = next.slabs?.filter(({ id }) => !removed.has(id));
        next.elementMaterials = next.elementMaterials?.filter(({ elementId }) => !removed.has(elementId));
      }
      next.roof = { ...model.roof, kind: op.roofKind, pitchDeg: op.pitchDeg, provenance,
        ...(op.slopeAxis ? { slopeAxis: op.slopeAxis } : {}), ...(op.material ? { material: op.material } : {}) };
      if (op.material) {
        next.materials.roof = materialColour(op.material);
        if (next.surfaceMaterials) delete next.surfaceMaterials.roof;
        if (op.roofKind === "flat" && ids.length) {
          next.elementMaterials = [...(next.elementMaterials ?? []).filter(({ elementId }) => !ids.includes(elementId)),
            ...ids.map((elementId) => ({ elementId, material: op.material!, color: materialColour(op.material!) }))];
        }
      }
      return { ok: true, model: next, targets: ["roof", ...ids, ...(op.material ? ["surface:roof"] : [])], summary: `Set the roof to ${op.roofKind}.` };
    }
    case "set_element_material": {
      if (!elementIds(model).includes(op.elementId)) return { ok: false, message: `No element ${op.elementId}.` };
      if (origin.elementMaterials?.some(({ elementId }) => elementId === op.elementId)) {
        const blocked = refuseConfirmed(origin, op.elementId, op.acknowledge);
        if (blocked) return blocked;
      }
      return viaEdit(model, { kind: "set_material", elementId: op.elementId, material: op.material, color: op.color ?? materialColour(op.material) }, [op.elementId], `Set ${op.elementId} to ${op.material}.`);
    }
    case "set_surface_material": {
      const next = structuredClone(model);
      next.materials = { ...next.materials, [op.surface]: materialColour(op.material) };
      next.surfaceMaterials = { ...next.surfaceMaterials, [op.surface]: op.material };
      return { ok: true, model: next, targets: [`surface:${op.surface}`], summary: `Set the ${op.surface} to ${op.material}.` };
    }
    case "set_level_height": {
      const level = model.levels?.find((item) => item.id === op.levelId);
      if (!level) return { ok: false, message: `No storey ${op.levelId}.` };
      const delta = op.height - level.height;
      if (same(delta, 0)) return { ok: false, message: `${level.name} is already ${op.height} high.` };
      // Walls of the full storey height follow the storey; shorter walls (parapets, screens) keep their own height.
      const resized = model.walls.filter((wall) => wallOn(wall, level) && same(wall.height, level.height));
      const blocked = refuseAnyConfirmed(origin, resized.map((wall) => wall.id), op.acknowledge);
      if (blocked) return blocked;
      const above = (base: number) => base > level.base + 1e-6;
      const next = structuredClone(model);
      next.levels = next.levels!.map((item) => (item.id === level.id ? { ...item, height: op.height } : above(item.base) ? { ...item, base: item.base + delta } : item));
      const resizedIds = new Set(resized.map((wall) => wall.id));
      next.walls = next.walls.map((wall) => resizedIds.has(wall.id) ? { ...wall, height: op.height }
        : above(wall.base ?? 0) ? { ...wall, base: (wall.base ?? 0) + delta } : wall);
      next.slabs = next.slabs?.map((slab) => (above(slab.base) ? { ...slab, base: slab.base + delta } : slab));
      next.footprints = next.footprints?.map((item) => above(item.base) ? { ...item, base: item.base + delta }
        : same(item.base, level.base) ? { ...item, height: op.height } : item);
      next.pergolas = next.pergolas?.map((item) => (above(item.base) ? { ...item, base: item.base + delta } : item));
      next.columns = next.columns?.map((item) => (above(item.base) ? { ...item, base: item.base + delta }
        : same(item.base, level.base) && same(item.height, level.height) ? { ...item, height: op.height } : item));
      next.forms = next.forms?.map((form) => (above(form.base) ? { ...form, base: form.base + delta } : form));
      // A stair rising from this storey to the next keeps reaching it; a stair higher up moves with its storey.
      next.stairs = next.stairs?.map((stair) => above(stair.base) ? { ...stair, base: stair.base + delta, top: stair.top + delta }
        : same(stair.base, level.base) && stair.top >= level.base + level.height - 1e-6 ? { ...stair, top: stair.top + delta } : stair);
      return changed(model, next, `Set ${level.name} to ${op.height} high; the storeys above move with it.`);
    }
    case "add_level": {
      const levels = [...(model.levels ?? [])].sort((a, b) => a.base - b.base);
      if (!levels.length) return { ok: false, message: "This model has no storeys to build on." };
      if (levels.length >= 8) return { ok: false, message: "A model holds at most eight storeys." };
      const top = levels[levels.length - 1];
      const height = op.height ?? top.height;
      const id = nextId(levels.map((level) => level.id), "level");
      const base = top.base + top.height;
      const next = structuredClone(model);
      next.levels = [...levels, { id, name: op.name, base, height }];
      let summary = `Added ${op.name} above ${top.name}.`;
      if (op.copyFromLevelId) {
        const from = levels.find((level) => level.id === op.copyFromLevelId);
        if (!from) return { ok: false, message: `No storey ${op.copyFromLevelId}.` };
        const usedIds = new Set([...elementIds(model), ...model.openings.map((o) => o.id)]);
        const copiedIdMap = new Map<string, string>();
        const copyId = (old: string, max = 60) => {
          const existing = copiedIdMap.get(old);
          if (existing) return existing;
          const prefix = `${id}.${old}`;
          let candidate = prefix.slice(0, max);
          if (usedIds.has(candidate)) {
            for (let n = 2; usedIds.has(candidate); n++) {
              const suffix = `-${n}`;
              candidate = `${prefix.slice(0, max - suffix.length)}${suffix}`;
            }
          }
          usedIds.add(candidate);
          copiedIdMap.set(old, candidate);
          return candidate;
        };
        const walls = model.walls.filter((wall) => wallOn(wall, from));
        const forms = (model.forms ?? []).filter((form) => form.levelId ? form.levelId === from.id : same(form.base, from.base));
        if (model.walls.length + walls.length > 1200) return { ok: false, message: "Copying that storey would exceed the model's wall limit." };
        if ((model.forms?.length ?? 0) + forms.length > 160) return { ok: false, message: "Copying that storey would exceed the model's form limit." };
        const wallIdSet = new Set(walls.map((w) => w.id));
        const openings = model.openings.filter((o) => wallIdSet.has(o.wallId));
        next.walls.push(...walls.map((wall) => ({
          ...wall, id: copyId(wall.id), base, height: same(wall.height, from.height) ? height : wall.height, levelId: id,
          spaceId: wall.spaceId ? copyId(wall.spaceId, 40) : undefined, curveId: wall.curveId ? copyId(wall.curveId) : undefined, provenance: "assumed" as const,
        })));
        next.openings.push(...openings.map((o) => ({
          ...o, id: copyId(o.id), wallId: copyId(o.wallId), provenance: "assumed" as const,
        })));
        const slabs = (model.slabs ?? []).filter((slab) => slab.role !== "site" && (slab.levelId ? slab.levelId === from.id : same(slab.base, from.base)));
        next.slabs = [...(next.slabs ?? []), ...slabs.map((slab) => ({ ...slab, id: copyId(slab.id), spaceId: copyId(slab.spaceId, 40), base, levelId: id, provenance: "assumed" as const }))];
        next.forms = [...(next.forms ?? []), ...forms.map((form) => ({ ...form, id: copyId(form.id), base, levelId: id, provenance: "assumed" as const }))];
        const rooms = (model.rooms ?? []).filter((room) => room.levelId === from.id);
        next.rooms = [...(next.rooms ?? []), ...rooms.map((room) => ({
          ...room, id: copyId(room.id), levelId: id, slabId: room.slabId ? copyId(room.slabId) : undefined, wallIds: room.wallIds.map((wallId) => copyId(wallId)),
          programSpaceId: undefined, provenance: "assumed" as const,
        }))];
        const copiedMaterials = (model.elementMaterials ?? []).filter((m) => copiedIdMap.has(m.elementId));
        if (copiedMaterials.length) {
          next.elementMaterials = [...(next.elementMaterials ?? []), ...copiedMaterials.map((m) => ({ ...m, elementId: copiedIdMap.get(m.elementId)! }))];
        }
        const reason = `Copied from ${from.name}; the references do not show this storey.`.slice(0, 200);
        next.uncertainty = [...(next.uncertainty ?? []), ...[...walls.map((wall) => copyId(wall.id)), ...slabs.map((slab) => copyId(slab.id)), ...forms.map((form) => copyId(form.id))].map((elementId) => ({ elementId, level: "high" as const, reason }))].slice(0, 2400);
        summary = `Added ${op.name} above ${top.name}, laid out as a copy of ${from.name} (assumed).`;
      }
      // Stairs drawn on the old top storey now arrive at the new one.
      next.stairs = next.stairs?.map((stair) => (same(stair.base, top.base) && !stair.toLevelId ? { ...stair, top: base, toLevelId: id } : stair));
      return changed(model, next, summary);
    }
    case "rename_level": {
      if (!model.levels?.some((level) => level.id === op.levelId)) return { ok: false, message: `No storey ${op.levelId}.` };
      const next = structuredClone(model);
      next.levels = next.levels!.map((level) => (level.id === op.levelId ? { ...level, name: op.name } : level));
      return { ok: true, model: next, targets: [op.levelId], summary: `Renamed the storey to ${op.name}.` };
    }
    case "move_room_vertex": {
      const room = model.rooms?.find((item) => item.id === op.roomId);
      const slab = room?.slabId ? model.slabs?.find((item) => item.id === room.slabId) : undefined;
      if (!room || !slab) return { ok: false, message: `No room ${op.roomId} with a floor outline.` };
      const old = (room.outline ?? slab.outline)[op.index];
      if (!old) return { ok: false, message: `Room ${room.label} has no corner ${op.index + 1}.` };
      const level = model.levels?.find((item) => item.id === room.levelId) ?? { id: room.levelId, base: slab.base };
      // Neighbouring rooms share corners: the corner moves wherever it is, on this storey only.
      const walls = model.walls.filter((wall) => wallOn(wall, level) && (near(wall.a, old) || near(wall.b, old)));
      const slabs = (model.slabs ?? []).filter((item) => same(item.base, slab.base)
        && [item.outline, ...(item.holes ?? [])].some((ring) => ring.some((p) => near(p, old))));
      const mappedRooms = (model.rooms ?? []).filter((item) => item.levelId === level.id && item.outline?.some((p) => near(p, old)));
      const blocked = refuseAnyConfirmed(origin, [...walls.map((wall) => wall.id), ...slabs.map((item) => item.id), ...mappedRooms.map(({ id }) => id)], op.acknowledge);
      if (blocked) return blocked;
      const next = structuredClone(model);
      const moved = new Set(walls.map((wall) => wall.id));
      next.walls = next.walls.map((wall) => (moved.has(wall.id) ? { ...wall, a: near(wall.a, old) ? op.to : wall.a, b: near(wall.b, old) ? op.to : wall.b } : wall));
      const movedSlabs = new Set(slabs.map((item) => item.id));
      const moveRing = (ring: P[]) => ring.map((p) => near(p, old) ? op.to : p);
      next.slabs = next.slabs!.map((item) => (movedSlabs.has(item.id) ? {
        ...item, outline: moveRing(item.outline), ...(item.holes ? { holes: item.holes.map(moveRing) } : {}),
      } : item));
      const movedRooms = new Set(mappedRooms.map(({ id }) => id));
      next.rooms = next.rooms!.map((item) => movedRooms.has(item.id) && item.outline ? { ...item, outline: moveRing(item.outline) } : item);
      return changed(model, next, `Moved corner ${op.index + 1} of ${room.label}.`);
    }
    case "set_glazing": {
      const walls = op.curveId ? model.walls.filter((wall) => wall.curveId === op.curveId) : model.walls.filter((wall) => wall.id === op.wallId);
      if (!walls.length) return { ok: false, message: op.curveId ? `No curve ${op.curveId}.` : `No wall ${op.wallId}.` };
      const blocked = refuseAnyConfirmed(origin, walls.map((wall) => wall.id), op.acknowledge);
      if (blocked) return blocked;
      const ids = new Set(walls.map((wall) => wall.id));
      const next = structuredClone(model);
      next.walls = next.walls.map((wall) => (ids.has(wall.id) ? { ...wall, glazed: op.glazed } : wall));
      return changed(model, next, `${op.glazed ? "Glazed" : "Made solid"} ${op.curveId ? `the curve ${op.curveId} (${walls.length} walls)` : `wall ${op.wallId}`}.`);
    }
    case "set_opening": {
      const opening = model.openings.find((item) => item.id === op.openingId);
      if (!opening) return { ok: false, message: `No opening ${op.openingId}.` };
      const blocked = refuseConfirmed(origin, op.openingId, op.acknowledge);
      if (blocked) return blocked;
      const kind = op.openingKind ?? opening.kind;
      const next = structuredClone(model);
      next.openings = next.openings.map((item) => (item.id === op.openingId ? {
        ...item, kind, offset: op.offset ?? item.offset, width: op.width ?? item.width, height: op.height ?? item.height,
        sill: kind === "door" ? 0 : op.sill ?? item.sill,
        assembly: op.assembly ?? item.assembly, recess: op.recess ?? item.recess,
        paneGrid: kind === "window" ? op.paneGrid === undefined ? item.paneGrid : op.paneGrid ?? undefined : undefined,
        swing: kind === "door" ? op.swing === undefined ? item.swing : op.swing ?? undefined : undefined,
      } : item));
      const clash = next.openings.some((item) => {
        const self = next.openings.find((o) => o.id === op.openingId)!;
        return item.id !== self.id && item.wallId === self.wallId && self.offset < item.offset + item.width && item.offset < self.offset + self.width;
      });
      if (clash) return { ok: false, message: `The changed opening would overlap another opening on wall ${opening.wallId}.` };
      return { ok: true, model: next, targets: [op.openingId], summary: `Changed opening ${op.openingId}.` };
    }
    case "extend_pergola": {
      const pergola = model.pergolas?.find((item) => item.id === op.pergolaId);
      if (!pergola) return { ok: false, message: `No pergola ${op.pergolaId}.` };
      const blocked = refuseConfirmed(origin, op.pergolaId, op.acknowledge);
      if (blocked) return blocked;
      const path = op.end === "b" ? pergola.path : [...pergola.path].reverse();
      const [p, q] = [path[path.length - 2], path[path.length - 1]];
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (length < 1e-9 || length + op.by < 0.3) return { ok: false, message: `The pergola's end section is too short to shorten by ${-op.by}.` };
      const end: P = [q[0] + ((q[0] - p[0]) / length) * op.by, q[1] + ((q[1] - p[1]) / length) * op.by];
      const extended = [...path.slice(0, -1), end];
      const next = structuredClone(model);
      next.pergolas = next.pergolas!.map((item) => (item.id === op.pergolaId ? { ...item, path: op.end === "b" ? extended : extended.reverse() } : item));
      return { ok: true, model: next, targets: [op.pergolaId], summary: `${op.by >= 0 ? "Extended" : "Shortened"} ${pergola.label} by ${Math.abs(op.by)} at its ${op.end === "a" ? "start" : "end"}.` };
    }
    case "add_stair": {
      const from = model.levels?.find(({ id }) => id === op.fromLevelId);
      const upper = model.slabs?.find(({ id, role }) => id === op.upperSlabId && !role);
      const to = model.levels?.find(({ id }) => id === upper?.levelId);
      const metre = 1 / METRES_PER[model.units];
      const lower = model.slabs?.filter(({ base }) => Math.abs(base - (from?.base ?? Infinity)) < 0.05 * metre) ?? [];
      const start = op.path[0], end = op.path.at(-1)!;
      if (!from || !to || to.base <= from.base || model.levels?.some(({ base }) => base > from.base && base < to.base) ||
          !lower.some((slab) => onSolidSlab(slab, start)) || op.path.slice(1).some((point, i) => near(point, op.path[i])) ||
          (model.stairs?.length ?? 0) >= 24 || elementIds(model).includes(op.id)) {
        return { ok: false, message: "Use a unique stair ID, adjacent storeys, a usable path and a lower occupied floor landing." };
      }
      if (!upper) return { ok: false, message: "Identify an occupied upper slab." };
      const rise = to.base - from.base;
      const runs = op.path.slice(1).map((b, i) => Math.hypot(b[0] - op.path[i][0], b[1] - op.path[i][1]));
      const run = runs.reduce((sum, n) => sum + n, 0);
      const steps = Math.max(3, Math.min(40, Math.round(rise / (0.17 * metre))));
      if (op.width < 0.9 * metre || op.width > 8 * metre || run > 100 * metre || rise / steps > 0.2 * metre || run / steps < 0.23 * metre) {
        return { ok: false, message: "The stair run, rise or clear width is too small for the rendered tread and riser layout. Choose a longer run or an appropriate geometry assembly." };
      }
      let host = upper;
      const cutSlabHoles = new Map<string, P[]>();
      if (op.opening) {
        const opening = op.opening;
        if (model.rooms?.some((room) => room.levelId === to.id && room.outline && roomOverlap(opening, room.outline) > 0.001 * metre ** 2)) {
          return { ok: false, message: "The proposed opening overlaps an existing mapped room. Preserve those room boundaries." };
        }
        const blockedUpper = refuseConfirmed(origin, upper.id, op.acknowledge);
        if (blockedUpper) return blockedUpper;
        if (opening.some((a, i) => !segmentInsideRing(a, opening[(i + 1) % opening.length], upper.outline, 0.001 * metre, upper.holes)) ||
            (upper.holes ?? []).some((hole) => roomOverlap(opening, hole) > 0.001 * metre ** 2)) {
          return { ok: false, message: "The proposed opening crosses a slab edge or another void on the target slab." };
        }
        cutSlabHoles.set(upper.id, opening);
        host = { ...upper, holes: [...(upper.holes ?? []), opening] };
        for (const slab of (model.slabs ?? [])) {
          if (slab === upper || slab.role || Math.abs(slab.base - to.base) >= 0.05 * metre) continue;
          if (roomOverlap(opening, slab.outline, slab.holes) <= 0.001 * metre ** 2) continue;
          const blockedOther = refuseConfirmed(origin, slab.id, op.acknowledge);
          if (blockedOther) return blockedOther;
          if ((slab.holes ?? []).some((hole) => roomOverlap(opening, hole) > 0.001 * metre ** 2)) {
            return { ok: false, message: `The proposed stair void overlaps an existing void on ${slab.id}.` };
          }
          const insideAll = !opening.some((a, i) => !segmentInsideRing(a, opening[(i + 1) % opening.length], slab.outline, 0.001 * metre, slab.holes));
          if (insideAll) {
            cutSlabHoles.set(slab.id, opening);
          } else {
            const clipped = polygon.intersection([opening], [slab.outline])?.[0]?.[0];
            if (clipped && clipped.length >= 3) {
              cutSlabHoles.set(slab.id, clipped.map(([x, y]) => [x, y] as P));
            }
          }
        }
      }
      if (!host.holes?.some((hole) => pointInPolygon(end, hole))) {
        return { ok: false, message: `The upper endpoint needs to reach a void in ${upper.id}.` };
      }
      const slabs = (model.slabs ?? []).map((slab) => {
        const extraHole = cutSlabHoles.get(slab.id);
        return extraHole ? { ...slab, holes: [...(slab.holes ?? []), extraHole] } : slab;
      });
      const overhead = slabs.filter((slab) => !slab.role && Math.abs(slab.base - to.base) < 0.05 * metre);
      let distance = 0;
      let minHeadroom = Infinity;
      for (const [i, length] of runs.entries()) {
        const a = op.path[i], b = op.path[i + 1];
        const nx = (a[1] - b[1]) / length, ny = (b[0] - a[0]) / length;
        const intervals = Math.ceil(length / (0.15 * metre));
        for (let j = 0; j <= intervals; j++) {
          const f = j / intervals, height = from.base + (distance + f * length) / run * rise;
          for (const side of [-op.width / 2, 0, op.width / 2]) {
            const sample: P = [a[0] + f * (b[0] - a[0]) + side * nx, a[1] + f * (b[1] - a[1]) + side * ny];
            for (const slab of overhead) {
              if (!onSolidSlab(slab, sample)) continue;
              const clearance = slab.base - slab.thickness - height;
              if (clearance < 2 * metre) {
                return { ok: false, message: `Upper slab ${slab.id} obstructs the flight or its arrival (${(clearance * METRES_PER[model.units]).toFixed(2)} m headroom < 2.00 m). Coordinate the void across every overlapping slab.` };
              }
              minHeadroom = Math.min(minHeadroom, clearance);
            }
          }
        }
        distance += length;
      }
      const previous = op.path.at(-2)!;
      const lastRun = runs.at(-1)!;
      const upperLanding: P = [end[0] + (end[0] - previous[0]) / lastRun * 0.65 * metre,
        end[1] + (end[1] - previous[1]) / lastRun * 0.65 * metre];
      if (!overhead.some((slab) => onSolidSlab(slab, upperLanding))) {
        return { ok: false, message: "The upper arrival has no landing within 0.65 m beyond the end of the flight. Align the flight with the edge of the void." };
      }
      const riserMm = Math.round(((rise * METRES_PER[model.units]) / steps) * 1000);
      const treadMm = Math.round(((run * METRES_PER[model.units]) / steps) * 1000);
      const headroomLabel = Number.isFinite(minHeadroom) ? `${(minHeadroom * METRES_PER[model.units]).toFixed(2)} m` : "clear";
      const touchedSlabs = op.opening ? [...cutSlabHoles.keys()] : [upper.id];
      return { ok: true, targets: [op.id, ...touchedSlabs],
        summary: `Added ${op.name} from ${from.name} to ${to.name} (${steps} risers @ ${riserMm} mm, tread ${treadMm} mm, min headroom ${headroomLabel}, landing (${upperLanding[0].toFixed(2)}, ${upperLanding[1].toFixed(2)})).`, model: {
        ...model, ...(op.opening ? { slabs } : {}), stairs: [...(model.stairs ?? []), { id: op.id, label: op.name, path: op.path, width: op.width,
          base: from.base, top: to.base, fromLevelId: from.id, toLevelId: to.id, provenance }],
      } };
    }
    case "connect_stair": {
      const stair = model.stairs?.find((item) => item.id === op.stairId);
      const from = model.levels?.find((level) => level.id === op.fromLevelId);
      const to = model.levels?.find((level) => level.id === op.toLevelId);
      if (!stair) return { ok: false, message: `No stair ${op.stairId}.` };
      if (!from || !to) return { ok: false, message: "Name two storeys of the model." };
      if (!(to.base > from.base)) return { ok: false, message: `${to.name} is not above ${from.name}.` };
      const blocked = refuseConfirmed(origin, op.stairId, op.acknowledge);
      if (blocked) return blocked;
      const next = structuredClone(model);
      next.stairs = next.stairs!.map((item) => (item.id === op.stairId ? { ...item, base: from.base, top: to.base, fromLevelId: from.id, toLevelId: to.id } : item));
      return { ok: true, model: next, targets: [op.stairId], summary: `${stair.label} now rises from ${from.name} to ${to.name}.` };
    }
    case "add_form": {
      if (elementIds(model).includes(op.form.id) || model.openings.some((opening) => opening.id === op.form.id)
        || (model.rooms ?? []).some((room) => room.id === op.form.id)) return { ok: false, message: `${op.form.id} is already used.` };
      const next = structuredClone(model);
      const support = op.form.restsOn ? model.forms?.find(({ id }) => id === op.form.restsOn) : undefined;
      if (op.form.restsOn && !support) return { ok: false, message: `No support form ${op.form.restsOn}.` };
      const base = support ? formTop(support) : op.form.base;
      const levelId = support && !model.levels?.some((level) => level.id === op.form.levelId && same(level.base, base)) ? undefined : op.form.levelId;
      next.forms = [...(next.forms ?? []), { ...op.form, base, levelId, provenance }];
      return { ok: true, model: next, targets: [op.form.id], summary: `Added ${op.form.role} form ${op.form.label}.` };
    }
    case "add_assembly": {
      if ((model.assemblies ?? []).some((a) => a.id === op.id)) return { ok: false, message: `${op.id} assembly is already used.` };
      if (op.parentId && !(model.assemblies ?? []).some((a) => a.id === op.parentId)) return { ok: false, message: `No parent assembly ${op.parentId}.` };
      const next = structuredClone(model);
      next.assemblies = [...(next.assemblies ?? []), { id: op.id, label: op.label, role: op.role, ...(op.parentId ? { parentId: op.parentId } : {}) }];
      return { ok: true, model: next, targets: [op.id], summary: `Added assembly ${op.label}.` };
    }
    case "remove_form": {
      const form = model.forms?.find((item) => item.id === op.formId);
      if (!form) return { ok: false, message: `No form ${op.formId}.` };
      const blocked = refuseConfirmed(origin, op.formId, op.acknowledge);
      if (blocked) return blocked;
      return viaEdit(model, { kind: "remove_element", elementId: op.formId, acknowledge: true }, [op.formId], `Removed form ${op.formId}.`);
    }
    case "set_form_parameter": {
      const form = model.forms?.find((item) => item.id === op.formId);
      if (!form) return { ok: false, message: `No form ${op.formId}.` };
      const blocked = refuseConfirmed(origin, form.id, op.acknowledge);
      if (blocked) return blocked;
      const { parameter, value } = op;
      let candidate: unknown;
      if (parameter === "base") candidate = { ...form, base: value };
      else if (form.kind === "sweep" && ["width", "endWidth", "height", "endHeight", "repeat", "twist"].includes(parameter)) candidate = { ...form, [parameter]: value };
      else if (form.kind === "loft" && parameter === "profile_elevation") {
        const index = op.profileIndex;
        if (index === undefined || !form.profiles[index]) return { ok: false, message: "Name an existing loft profile index." };
        candidate = { ...form, profiles: form.profiles.map((profile, i) => i === index ? { ...profile, elevation: value } : profile) };
      } else if (form.kind === "loft" && parameter === "thickness") candidate = { ...form, thickness: value };
      else if (form.kind === "extrude" && ["height", "taper", "twist", "thickness"].includes(parameter)) candidate = { ...form, [parameter]: value };
      else if (form.kind === "revolve" && (parameter === "angle" || parameter === "thickness")) candidate = { ...form, [parameter]: value };
      else return { ok: false, message: `${parameter} cannot be set on a ${form.kind} form.` };
      return replaceForm(model, form.id, candidate, `Changed ${parameter} on form ${form.id}.`, { origin, acknowledge: op.acknowledge, provenance });
    }
    case "move_form_point": {
      const form = model.forms?.find((item) => item.id === op.formId);
      if (!form) return { ok: false, message: `No form ${op.formId}.` };
      const blocked = refuseConfirmed(origin, form.id, op.acknowledge);
      if (blocked) return blocked;
      let candidate: unknown;
      if (form.kind === "sweep") {
        if (op.profileIndex !== undefined) return { ok: false, message: "A sweep control point has no profile index." };
        if (!form.spine.points[op.pointIndex]) return { ok: false, message: `Sweep ${form.id} has no control point ${op.pointIndex + 1}.` };
        candidate = { ...form, spine: { ...form.spine, points: form.spine.points.map((point, i) => i === op.pointIndex ? op.to : point) } };
      } else if (form.kind === "loft") {
        const profileIndex = op.profileIndex;
        if (profileIndex === undefined || !form.profiles[profileIndex]) return { ok: false, message: "Name an existing loft profile index." };
        if (!form.profiles[profileIndex].outline[op.pointIndex]) return { ok: false, message: `Loft profile ${profileIndex + 1} has no vertex ${op.pointIndex + 1}.` };
        candidate = { ...form, profiles: form.profiles.map((profile, i) => i === profileIndex ? {
          ...profile, outline: profile.outline.map((point, j) => j === op.pointIndex ? op.to : point),
        } : profile) };
      } else if (form.kind === "component") {
        return { ok: false, message: `${form.id} is a parametric component. Change its parameters with set_component.` };
      } else if (form.kind === "extrude") {
        if (op.profileIndex !== undefined) return { ok: false, message: "An extrusion outline has no profile index." };
        if (!form.outline[op.pointIndex]) return { ok: false, message: `Extrude ${form.id} has no outline vertex ${op.pointIndex + 1}.` };
        candidate = { ...form, outline: form.outline.map((point, i) => i === op.pointIndex ? op.to : point) };
      } else if (form.kind === "mesh") {
        return { ok: false, message: `${form.id} is custom indexed mesh geometry (${form.sourceProgram ?? "custom"}). Edit its base or regenerate the source program.` };
      } else {
        if (op.profileIndex !== undefined) return { ok: false, message: "A revolve profile has no profile index." };
        if (!form.profile[op.pointIndex]) return { ok: false, message: `Revolve ${form.id} has no profile point ${op.pointIndex + 1}.` };
        candidate = { ...form, profile: form.profile.map((point, i) => i === op.pointIndex ? op.to : point) };
      }
      return replaceForm(model, form.id, candidate, `Moved a control point on form ${form.id}.`, { origin, acknowledge: op.acknowledge, provenance });
    }
    case "set_component": {
      const form = model.forms?.find((item) => item.id === op.formId);
      if (!form) return { ok: false, message: `No form ${op.formId}.` };
      if (form.kind !== "component") return { ok: false, message: `${form.id} is a ${form.kind} form, not a component.` };
      const blocked = refuseConfirmed(origin, form.id, op.acknowledge);
      if (blocked) return blocked;
      const value = op.value ?? op.option ?? op.flag;
      if (value === undefined) return { ok: false, message: `Give a value for ${op.field}.` };
      if (op.field === "rotation") {
        if (typeof value !== "number") return { ok: false, message: "Rotation is a number of degrees." };
        return replaceForm(model, form.id, { ...form, rotation: value }, `Rotated ${form.label} to ${value} degrees.`, { origin, acknowledge: op.acknowledge, provenance });
      }
      const spec = { ...form.component, [op.field]: value } as Record<string, unknown>;
      const candidate = FormSchema.safeParse({ ...form, component: spec });
      if (!candidate.success) return { ok: false, message: `${form.label}: ${candidate.error.issues[0]?.message ?? "invalid value"}.` };
      if (candidate.data.kind !== "component" || !(op.field in candidate.data.component)) {
        return { ok: false, message: `A ${form.component.type} has no ${op.field}.` };
      }
      return replaceForm(model, form.id, candidate.data, `Set ${op.field} of ${form.label} to ${value}.`, { origin, acknowledge: op.acknowledge, provenance });
    }
    case "add_screen_bays": {
      const wall = model.walls.find(({ id }) => id === op.wallId);
      const outside = wall && !wall.curveOffset ? exteriorSide(wall, model) : 0;
      const metre = 1 / METRES_PER[model.units];
      const thickness = op.thickness ?? 0.07 * metre;
      const windows = model.openings.filter(({ wallId, kind }) => wallId === op.wallId && kind === "window");
      const ids = new Set([...elementIds(model), ...(model.assemblies ?? []).map(({ id }) => id)]);
      if (!wall || !outside || !windows.length || windows.length > 12 || (model.forms?.length ?? 0) + windows.length > 160 ||
          op.standOff < 0.12 * metre || op.standOff > 1.5 * metre || thickness < 0.03 * metre || thickness > 0.2 * metre ||
          op.cellSize < 0.12 * metre || op.cellSize > 0.85 * metre || ids.has(op.id)) {
        return { ok: false, message: "Choose a straight exterior wall with 1–12 windows, a unique assembly ID and a feasible screen stand-off, thickness and cell scale." };
      }
      const path = wallPath(wall, model.units);
      const forms: ParametricForm[] = [];
      for (const [i, window] of windows.entries()) {
        const id = `${op.id}-bay-${i + 1}`;
        if (ids.has(id)) return { ok: false, message: `Screen bay ID ${id} already exists.` };
        const mid = (window.offset + window.width / 2) / path.length;
        const { point, tangent } = path.frame(mid);
        const offset = wall.thickness / 2 + op.standOff + thickness / 2;
        const parsed = FormSchema.safeParse({ id, label: `Façade screen bay ${i + 1}`, kind: "component", role: "screen", provenance,
          assemblyId: op.id, base: (wall.base ?? 0) + window.sill,
          center: [point[0] + outside * tangent.y * offset, point[1] - outside * tangent.x * offset],
          rotation: Math.atan2(tangent.y, tangent.x) * 180 / Math.PI,
          component: { type: "screen", pattern: op.pattern, width: window.width, height: window.height, depth: thickness, cell: op.cellSize } });
        if (!parsed.success) return { ok: false, message: `Window ${window.id}: ${parsed.error.issues[0].message}` };
        forms.push(parsed.data);
      }
      return { ok: true, targets: [wall.id, op.id, ...forms.map(({ id }) => id)],
        summary: `Composed ${forms.length} screen bays from the windows of ${wall.id}.`, model: {
          ...model, forms: [...(model.forms ?? []), ...forms],
          assemblies: [...(model.assemblies ?? []), { id: op.id, label: "Façade screen bays", role: "envelope" }],
          elementMaterials: [...(model.elementMaterials ?? []), ...forms.map(({ id }) => ({ elementId: id, material: op.material, color: materialColour(op.material) }))],
        } };
    }
    case "develop_facade_zone": {
      const selected = selectExteriorWalls(model, { wallIds: op.wallIds, side: op.side, levelId: op.levelId });
      const walls = op.wallIds?.length
        ? [...new Set(op.wallIds)].map((id) => model.walls.find((wall) => wall.id === id))
        : selected;
      if (!walls.length || !walls.every((wall) => wall && !wall.curveOffset && exteriorSide(wall, model)) || !Object.keys(op.treatment).length) {
        return { ok: false, message: "Choose named straight exterior walls (or a building side) and at least one façade treatment parameter." };
      }
      const wallIds = walls.map((wall) => wall!.id);
      for (const id of wallIds) {
        const blocked = refuseConfirmed(origin, id, op.acknowledge);
        if (blocked) return blocked;
        if (origin.walls.find((wall) => wall.id === id)?.facade?.provenance === "confirmed" && !op.acknowledge) {
          return { ok: false, message: `The façade of ${id} is confirmed. Confirm the zone change first.`, needsConfirmation: true, elementIds: [id] };
        }
      }
      const ids = new Set(wallIds);
      const material = op.material;
      return { ok: true, targets: [...ids], summary: `Developed a coordinated façade zone across ${ids.size} exterior wall${ids.size === 1 ? "" : "s"}.`, model: {
        ...model, walls: model.walls.map((wall) => ids.has(wall.id) ? { ...wall, facade: { ...wall.facade, ...op.treatment, provenance }, provenance } : wall),
        ...(material ? { elementMaterials: [...(model.elementMaterials ?? []).filter(({ elementId }) => !ids.has(elementId)),
          ...[...ids].map((elementId) => ({ elementId, material, color: materialColour(material) }))] } : {}),
      } };
    }
    case "develop_entrance":
      return buildEntranceAssembly(model, op, origin, provenance, isConfirmed);
    case "compose_double_height_space":
      return buildDoubleHeightSpace(model, op, origin, provenance, isConfirmed);
    case "add_connecting_bridge":
      return buildConnectingBridge(model, op, provenance);
    case "compose_architectural_assembly":
      return buildArchitecturalAssembly(model, op, provenance);
    case "set_facade": {
      const target = op.wallId ?? "facade";
      const wall = op.wallId ? model.walls.find(({ id }) => id === op.wallId) : undefined;
      if (op.wallId && (!wall || wallPath(wall, model.units).arc || !exteriorSide(wall, model))) {
        return { ok: false, message: "Choose a straight exterior wall for a local façade change." };
      }
      const protectedFacade = op.wallId ? origin.walls.find(({ id }) => id === op.wallId)?.facade : origin.facade;
      if (protectedFacade?.provenance === "confirmed" && !op.acknowledge) {
        return { ok: false, message: "The façade treatment was confirmed. Confirm the change.", needsConfirmation: true, elementIds: [target] };
      }
      const blocked = wall ? refuseConfirmed(origin, wall.id, op.acknowledge) : null;
      if (blocked) return blocked;
      const value = op.option ?? op.value ?? op.flag;
      if (value === undefined) return { ok: false, message: `Give a value for ${op.facadeField}.` };
      const parsed = FacadeSpec.safeParse({ ...(wall ? wall.facade : model.facade), [op.facadeField]: value });
      if (!parsed.success) return { ok: false, message: `Façade ${op.facadeField}: ${parsed.error.issues[0]?.message ?? "invalid value"}.` };
      const next = structuredClone(model);
      const facade = { ...parsed.data, provenance };
      if (wall) next.walls = next.walls.map((item) => item.id === wall.id ? { ...item, facade, provenance } : item);
      else next.facade = facade;
      return { ok: true, model: next, targets: [target], summary: `Set the façade ${op.facadeField}${wall ? ` on wall ${wall.id}` : ""} to ${value}.` };
    }
    case "add_concept": {
      const conceptAliases: Record<string, string> = {
        "paved-plaza": "landscaped-plaza",
        plaza: "landscaped-plaza",
        "forecourt": "landscaped-plaza",
        tree: "courtyard-tree",
        "shade-tree": "courtyard-tree",
        pool: "water-basin",
        "reflecting-pool": "water-basin",
        skylight: "skylight",
        ramp: "accessible-ramp",
      };
      const directComponents: Record<string, ComponentWire> = {
        bench: { type: "furniture", shape: "bench", width: op.width ?? op.size ?? 1.8, depth: op.depth ?? 0.55, height: 0.45, count: 1 },
        planter: { type: "landscape", shape: "planter", width: op.width ?? op.size ?? 1.6, depth: op.depth ?? 1.6, height: 0.55, count: 1 },
        shrub: { type: "landscape", shape: "shrub", width: op.width ?? op.size ?? 1.2, depth: op.depth ?? 1.2, height: 1.0, count: 1 },
        "bollard-row": { type: "landscape", shape: "bollard-row", width: op.width ?? op.length ?? 6, depth: 0.25, height: 0.9, count: 4 },
        "stepped-terrace": { type: "landscape", shape: "stepped-terrace", width: op.width ?? op.size ?? 6, depth: op.depth ?? 4, height: 0.6, count: 3 },
      };
      const resolvedConcept = conceptAliases[op.concept] ?? op.concept;
      const item = concept(resolvedConcept);
      const support = op.restsOn ? model.forms?.find((form) => form.id === op.restsOn) : undefined;
      if (op.restsOn && !support) return { ok: false, message: `No form ${op.restsOn} to stand on.` };
      const level = op.levelId ? model.levels?.find((entry) => entry.id === op.levelId) : undefined;
      if (op.levelId && !level) return { ok: false, message: `No storey ${op.levelId}.` };
      const arch = op.option && (ARCH_SHAPES as readonly string[]).includes(op.option) ? op.option as ComponentWire["arch"] : undefined;
      const label = op.name ?? item?.term ?? op.concept;
      const direct = directComponents[resolvedConcept];
      const expanded = direct
        ? { ok: true as const, components: [{ ...direct, label, at: op.center, rotation: op.rotation ?? 0 }] as (ComponentWire & { label: string; at: P; rotation?: number; on?: string })[] }
        : expandConcept({ concept: resolvedConcept, label, at: op.center, size: op.size, rotation: op.rotation,
            arch, shape: arch ? undefined : op.option as ComponentWire["shape"] });
      if (!expanded.ok) return { ok: false, message: expanded.message };
      const prefix = op.id ?? `${op.concept}-${(model.forms?.length ?? 0) + 1}`;
      const parts = expanded.components;
      const ids = parts.map((_, k) => (parts.length === 1 ? prefix : `${prefix}-${k + 1}`));
      const taken = new Set([...elementIds(model), ...model.openings.map(({ id }) => id), ...(model.assemblies ?? []).map(({ id }) => id)]);
      if (ids.some((id) => taken.has(id)) || taken.has(prefix)) return { ok: false, message: `${prefix} is already used.` };
      const assemblyId = parts.length > 1 ? prefix : undefined;
      const placed = new Map<string, ParametricForm>();
      for (const [k, part] of parts.entries()) {
        // The first part takes the instance's extent; a recipe's upper parts keep their proportions.
        const extent = k ? {} : Object.fromEntries((["length", "width", "depth"] as const).flatMap((key) => op[key] !== undefined ? [[key, op[key]]] : []));
        const spec = componentFromWire({ ...part, ...extent } as ComponentWire);
        if (!spec.ok) return { ok: false, message: `${part.label}: ${spec.message.replace(/ Invalid input: expected number, received undefined/, " is needed")}` };
        const seat = part.on ? placed.get(part.on) : support;
        const form = FormSchema.safeParse({
          id: ids[k], label: part.label, role: COMPONENT_ROLE[spec.spec.type], kind: "component",
          base: seat ? formTop(seat) : (level?.base ?? 0) + (op.base ?? 0), center: part.at,
          rotation: (((part.rotation ?? 0) % 360) + 360) % 360, component: spec.spec, provenance,
          ...(seat ? { restsOn: seat.id } : level && !op.base ? { levelId: level.id } : {}), ...(assemblyId ? { assemblyId } : {}),
        });
        if (!form.success) return { ok: false, message: `${part.label}: ${form.error.issues[0]?.message ?? "invalid"}.` };
        placed.set(part.label, form.data);
      }
      const next = structuredClone(model);
      next.forms = [...(next.forms ?? []), ...placed.values()];
      if (assemblyId) next.assemblies = [...(next.assemblies ?? []), { id: assemblyId, label,
        role: op.concept === "minaret" ? "vertical-element" : "secondary-mass" }];
      return { ok: true, model: next, targets: assemblyId ? [...ids, assemblyId] : ids, summary: `Added ${label}${item && item.term !== label ? ` (${item.term})` : ""}${parts.length > 1 ? `: ${parts.map((part) => part.label.slice(label.length + 1)).join(", ")}` : ""}.` };
    }
    case "add_mass": {
      const levels = model.levels?.length
        ? model.levels
        : [{ id: "level-1", name: "Ground", base: 0, height: model.walls[0]?.height ?? 3.2 }];
      const from = op.fromLevelId ? levels.findIndex((l) => l.id === op.fromLevelId) : 0;
      const to = op.toLevelId ? levels.findIndex((l) => l.id === op.toLevelId) : from;
      if (from < 0 || to < 0 || from > to) return { ok: false, message: "Specify valid ground-to-top levels for the added mass." };
      if (op.topWallHeight !== undefined && op.topWallHeight * METRES_PER[model.units] < 2.4) {
        return { ok: false, message: "The highest occupied storey needs at least 2.4 m in this mass operation." };
      }
      const roundCoord = (n: number) => Math.round(n * 1e4) / 1e4;
      const rectOutline = (x: number, y: number, width: number, depth: number, rotDeg = 0): P[] => {
        const hw = width / 2, hd = depth / 2, rad = (rotDeg * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
        return ([[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]] as const).map(([lx, ly]): P => [
          roundCoord(x + lx * c - ly * s),
          roundCoord(y + lx * s + ly * c),
        ]);
      };
      const resolvedOutline = op.outline ?? (op.bounds
        ? rectOutline(op.bounds.x, op.bounds.y, op.bounds.width, op.bounds.depth, op.bounds.rotationDeg ?? 0)
        : undefined);
      if (!resolvedOutline) {
        return { ok: false, message: "Provide an outline polygon or bounds { x, y, width, depth } for add_mass." };
      }
      let resolvedCourtyard = op.courtyard;
      if (resolvedCourtyard === undefined && op.courtyardInset !== undefined) {
        const metre = 1 / METRES_PER[model.units];
        if (op.bounds) {
          const innerW = op.bounds.width - 2 * op.courtyardInset;
          const innerD = op.bounds.depth - 2 * op.courtyardInset;
          if (innerW < 2 * metre || innerD < 2 * metre) {
            return { ok: false, message: "The courtyardInset leaves too little interior courtyard span." };
          }
          resolvedCourtyard = {
            outline: rectOutline(op.bounds.x, op.bounds.y, innerW, innerD, op.bounds.rotationDeg ?? 0),
          };
        } else {
          const cx = resolvedOutline.reduce((sum, p) => sum + p[0], 0) / resolvedOutline.length;
          const cy = resolvedOutline.reduce((sum, p) => sum + p[1], 0) / resolvedOutline.length;
          const insetOutline = resolvedOutline.map(([px, py]): P => {
            const d = Math.hypot(px - cx, py - cy);
            const scale = d > op.courtyardInset! ? (d - op.courtyardInset!) / d : 0.25;
            return [roundCoord(cx + (px - cx) * scale), roundCoord(cy + (py - cy) * scale)];
          });
          if (Math.abs(polygonArea(insetOutline)) < 4 * metre ** 2 || polygon.difference([insetOutline], [resolvedOutline]).length) {
            return { ok: false, message: "The courtyardInset did not produce a valid inner courtyard inside the mass outline." };
          }
          resolvedCourtyard = { outline: insetOutline };
        }
      }
      const taken = new Set([...elementIds(model), ...model.openings.map((o) => o.id), ...(model.footprints ?? []).map((f) => f.id),
        ...(model.editableMasses ?? []).map((mass) => mass.id)]);
      const prefix = op.id ?? nextId([...taken], "mass");
      if (taken.has(prefix)) return { ok: false, message: `${prefix} is already used.` };
      const primary: MultiPolygon[] = levels.map((level, idx) => {
        const slabs = (model.slabs ?? []).filter((slab) => !slab.role && same(slab.base, level.base));
        if (slabs.length) return slabs.map(({ outline, holes }) => [outline, ...(holes ?? [])]);
        const fps = (model.footprints ?? []).filter((fp) => !fp.void && same(fp.base, level.base));
        if (fps.length) return fps.map((fp) => [polygonArea(fp.outline) < 0 ? [...fp.outline].reverse() : fp.outline, ...(fp.holes ?? [])]);
        if (idx === 0) {
          const ring = polygonArea(model.floor) < 0 ? [...model.floor].reverse() : model.floor;
          return [[ring]];
        }
        return [];
      });
      const addedMaterials: NonNullable<Geometry["elementMaterials"]> = [];
      const composed = compileMasses([{
        label: op.label ?? prefix,
        outline: resolvedOutline,
        from,
        to,
        setback: op.setback,
        roof: op.roof,
        rise: op.rise,
        topWallHeight: op.topWallHeight,
        glazed: op.glazed,
        detached: op.detached,
        bay: op.bay,
        plateStep: op.plateStep,
        facadeEdges: op.facadeEdges,
        entryEdge: op.entryEdge,
        window: op.window,
        roofFinish: op.roofFinish,
        thickness: op.thickness,
        ...(op.material ? { finish: { material: op.material, color: op.materialColor } } : {}),
        visibleIn: [],
      }, ...(resolvedCourtyard ? [{ label: "courtyard", outline: resolvedCourtyard.outline, from, to, subtract: true, glazed: resolvedCourtyard.glazed }] : [])], {
        levels,
        primary,
        slabThickness: levels.map((_, i) => op.slabThicknesses?.[i] ?? 0.25),
        preservePrimary: true,
        evidence: () => "proposed",
        finish: (elementId, value) => {
          if (!value) return;
          const mat = value.material as MaterialName;
          addedMaterials.push({ elementId, material: mat, color: value.color ?? materialColour(mat) });
        },
      });
      if (composed.issues.length) return { ok: false, message: composed.issues[0] };
      if (resolvedCourtyard && (op.roof === "shell" || op.roof === "barrel")) return { ok: false, message: "Use a flat or open roof for an exposed courtyard." };
      if (resolvedCourtyard && composed.footprints.filter(({ id }) => id.startsWith("mass-1-")).some(({ outline, base }) =>
        polygon.difference([resolvedCourtyard.outline], [outline]).length ||
        primary[levels.findIndex((level) => same(level.base, base))].some((solid) => polygon.intersection(solid, [resolvedCourtyard.outline]).length))) {
        return { ok: false, message: "The courtyard must stay inside this mass and clear of the surrounding occupied floor plates on every storey." };
      }
      composed.buildWalls();
      const slug = (op.label ?? prefix).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 22);
      const rawSlugPrefix = `mass-1-${slug}`;
      const rekey = (id: string) => id.startsWith(rawSlugPrefix) ? `${prefix}${id.slice(rawSlugPrefix.length)}`
        : id.replace(/^mass-2-courtyard(?=-)/, `${prefix}-court`);
      const existingSlabs = model.slabs ?? [];
      const existingIds = new Set(existingSlabs.map((s) => s.id));
      const allPlates = composed.plates(existingSlabs);
      if (composed.issues.length) return { ok: false, message: composed.issues[0] };
      const newSlabs = allPlates
        .filter((s) => !existingIds.has(s.id) && s.id.startsWith("mass-1-"))
        .map((s) => ({ ...s, id: rekey(s.id), spaceId: rekey(s.spaceId), provenance }));
      const newWalls = composed.walls.map((w) => ({ ...w, id: rekey(w.id), provenance }));
      const newOpenings = composed.openings.map((o) => ({ ...o, id: rekey(o.id), wallId: rekey(o.wallId), provenance }));
      const newForms = composed.forms.map((f) => ({ ...f, id: rekey(f.id), provenance }));
      const newFootprints = composed.footprints.filter((fp) => /^mass-[12]-/.test(fp.id)).map((fp) => ({ ...fp, id: rekey(fp.id) }));
      const newMats = addedMaterials.map((m) => ({ ...m, elementId: rekey(m.elementId) }));
      const next = structuredClone(model);
      next.walls.push(...newWalls);
      next.openings.push(...newOpenings);
      if (newSlabs.length) next.slabs = [...existingSlabs, ...newSlabs];
      if (newForms.length) next.forms = [...(next.forms ?? []), ...newForms];
      if (newFootprints.length) next.footprints = [...(next.footprints ?? []), ...newFootprints];
      if (newMats.length) next.elementMaterials = [...(next.elementMaterials ?? []), ...newMats];
      const targets = [...newWalls, ...newOpenings, ...newSlabs, ...newForms, ...newFootprints].map((item) => item.id);
      if (targets.some((id) => taken.has(id))) return { ok: false, message: `${prefix} collides with an existing element.` };
      const recipe = MassRecipe.parse({ ...op, outline: resolvedOutline, courtyard: resolvedCourtyard });
      const record = EditableMass.safeParse({ id: prefix, units: model.units, recipe, memberIds: targets, fingerprint: massFingerprint(next, new Set(targets)) });
      if (!record.success || (model.editableMasses?.length ?? 0) >= 32) return { ok: false, message: "The editable mass exceeds the canonical model limits." };
      next.editableMasses = [...(model.editableMasses ?? []), record.data];
      return { ok: true, model: next, targets: [...targets, prefix], summary: `Added mass ${op.label ?? prefix} with ${newWalls.length} walls.` };
    }
    case "edit_mass": {
      const mass = model.editableMasses?.find(({ id }) => id === op.massId);
      if (!mass || mass.units !== model.units) return { ok: false, message: "Select a mass with a recorded recipe in this model's units." };
      const members = new Set(mass.memberIds);
      const blocked = refuseAnyConfirmed(origin, mass.memberIds, op.acknowledge);
      if (blocked) return blocked;
      if (massFingerprint(model, members) !== mass.fingerprint) return { ok: false, message: "This mass has independently edited members. Keep those edits and refine their affected elements individually." };
      if (model.rooms?.some(({ slabId, wallIds }) => (slabId && members.has(slabId)) || wallIds.some((id) => members.has(id))) ||
          model.forms?.some(({ id, restsOn }) => !members.has(id) && restsOn && members.has(restsOn)) ||
          model.openings.some(({ id, wallId }) => !members.has(id) && members.has(wallId))) {
        return { ok: false, message: "A room, opening or supported form depends on this mass. Resolve that relationship before reshaping it." };
      }
      const recipe = { ...mass.recipe, ...op.changes };
      if (op.transform) {
        const { translate: [dx, dy] = [0, 0], rotationDeg = 0, planScale = 1, pivot = recipe.outline[0] } = op.transform;
        const angle = rotationDeg * Math.PI / 180, c = Math.cos(angle) * planScale, s = Math.sin(angle) * planScale;
        const vector = ([x, y]: P): P => [x * c - y * s, x * s + y * c];
        const point = ([x, y]: P): P => {
          const [tx, ty] = vector([x - pivot[0], y - pivot[1]]);
          return [tx + pivot[0] + dx, ty + pivot[1] + dy];
        };
        recipe.outline = recipe.outline.map(point);
        if (recipe.courtyard) recipe.courtyard = { ...recipe.courtyard, outline: recipe.courtyard.outline.map(point) };
        if (recipe.plateStep) recipe.plateStep = { ...recipe.plateStep, pivot: point(recipe.plateStep.pivot),
          shift: recipe.plateStep.shift && vector(recipe.plateStep.shift) };
      }
      const checked = MassRecipe.safeParse(recipe);
      if (!checked.success) return { ok: false, message: checked.error.issues[0]?.message ?? "Invalid mass recipe." };
      const keep = <T extends { id: string },>(list: T[]) => list.filter(({ id }) => !members.has(id));
      const base = { ...model, walls: keep(model.walls), openings: keep(model.openings),
        slabs: model.slabs && keep(model.slabs), forms: model.forms && keep(model.forms), footprints: model.footprints && keep(model.footprints),
        elementMaterials: model.elementMaterials?.filter(({ elementId }) => !members.has(elementId)),
        editableMasses: model.editableMasses?.filter(({ id }) => id !== mass.id) };
      const rebuilt = applyOne(base, { kind: "add_mass", id: mass.id, ...checked.data }, origin, provenance);
      if (!rebuilt.ok) return rebuilt;
      const oldPlates = (model.slabs ?? []).filter(({ id, role }) => members.has(id) && !role);
      const newIds = new Set(rebuilt.model.editableMasses?.find(({ id }) => id === mass.id)?.memberIds);
      const newPlates = (rebuilt.model.slabs ?? []).filter(({ id, role }) => newIds.has(id) && !role);
      const oldSolids = (model.footprints ?? []).filter(({ id, void: cut }) => members.has(id) && !cut);
      const newSolids = (rebuilt.model.footprints ?? []).filter(({ id, void: cut }) => newIds.has(id) && !cut);
      for (const slab of base.slabs ?? []) {
        if (slab.role === "roof") continue;
        const lower = model.levels?.find((level) => same(level.base + level.height, slab.base));
        const shape = [slab.outline, ...(slab.holes ?? [])];
        const oldOverlap = oldSolids.filter(({ base }) => same(base, slab.base)).map(({ outline }) => [outline]);
        const newOverlap = newSolids.filter(({ base }) => same(base, slab.base)).map(({ outline }) => [outline]);
        const intrusion = polygon.intersection(shape, newOverlap);
        if (intrusion.length && polygon.difference(intrusion, oldOverlap).length) return { ok: false, message: `This change would create a new intersection with ${slab.label}.` };
        const before = oldPlates.filter(({ base: datum }) => lower && same(datum, lower.base))
          .map(({ outline, holes }) => [outline, ...(holes ?? [])]);
        const after = newPlates.filter(({ base: datum }) => lower && same(datum, lower.base))
          .map(({ outline, holes }) => [outline, ...(holes ?? [])]);
        const lost = polygon.intersection(shape, before);
        if (lost.length && polygon.difference(lost, after).length) return { ok: false, message: `This change would remove shared support beneath ${slab.label}.` };
      }
      return changed(model, rebuilt.model, `Rebuilt the editable mass ${mass.recipe.label ?? mass.id}.`);
    }
    case "add_program": {
      const currentPrograms = model.programs
        ? Programs.safeParse(model.programs)
        : { success: true as const, data: { definitions: [], instances: [] } };
      if (!currentPrograms.success) return { ok: false, message: "Existing model program definitions are malformed." };
      const defs = [...currentPrograms.data.definitions];
      if (op.definition) {
        const defList = Programs.shape.definitions.element.safeParse(op.definition);
        if (!defList.success) return { ok: false, message: `Invalid program definition: ${defList.error.issues[0]?.message ?? "malformed"}.` };
        if (!defs.some((d) => d.key === defList.data.key)) defs.push(defList.data);
      }
      const defKey = op.definitionKey ?? (op.definition && typeof op.definition.key === "string" ? op.definition.key : op.key);
      if (!defs.some((d) => d.key === defKey)) return { ok: false, message: `No program definition ${defKey}.` };
      if (currentPrograms.data.instances.some((inst) => inst.key === op.key)) return { ok: false, message: `Program instance ${op.key} already exists.` };
      const levels = model.levels?.length ? model.levels : [{ id: "level-1", name: "Ground", base: 0, height: model.walls[0]?.height ?? 3.2 }];
      const levelIdx = op.levelId ? levels.findIndex((l) => l.id === op.levelId) : 0;
      if (op.levelId && levelIdx < 0) return { ok: false, message: `No storey ${op.levelId}.` };
      const newInstance = {
        key: op.key,
        definition: defKey,
        at: op.at,
        ...(op.offset !== undefined ? { offset: op.offset } : {}),
        ...(op.rotation !== undefined ? { rotation: op.rotation } : {}),
        ...(op.scale !== undefined ? { scale: op.scale } : {}),
        ...(op.levelId ? { level: levelIdx } : {}),
        ...(op.instanced !== undefined ? { instanced: op.instanced } : {}),
        ...(op.arguments?.length ? { arguments: op.arguments } : {}),
        ...(op.linear ? { linear: op.linear } : {}),
        ...(op.radial ? { radial: op.radial } : {}),
      };
      const updated = Programs.safeParse({ definitions: defs, instances: [...currentPrograms.data.instances, newInstance] });
      if (!updated.success) return { ok: false, message: `Invalid program placement: ${updated.error.issues[0]?.message ?? "malformed"}.` };
      const top = Math.max(...levels.map((l) => l.base + l.height));
      const compiled = compileProgramsToForms({ definitions: updated.data.definitions, instances: [updated.data.instances.at(-1)!] }, levels, top, provenance);
      if (compiled.issues.length) return { ok: false, message: compiled.issues[0] };
      const taken = new Set([...elementIds(model), ...(model.assemblies ?? []).map((a) => a.id)]);
      if (compiled.forms.some((f) => taken.has(f.id)) || compiled.assemblies.some((a) => taken.has(a.id))) {
        return { ok: false, message: `Program ${op.key} collides with existing element ids.` };
      }
      const next = structuredClone(model);
      next.programs = updated.data;
      next.forms = [...(next.forms ?? []), ...compiled.forms];
      if (compiled.assemblies.length) next.assemblies = [...(next.assemblies ?? []), ...compiled.assemblies];
      if (compiled.elementMaterials.length) next.elementMaterials = [...(next.elementMaterials ?? []), ...compiled.elementMaterials];
      return {
        ok: true,
        model: next,
        targets: [...compiled.forms.map((f) => f.id), ...compiled.assemblies.map((a) => a.id), "programs"],
        summary: `Placed program ${op.label ?? op.key} (${compiled.forms.length} form${compiled.forms.length === 1 ? "" : "s"}).`,
      };
    }
    case "set_program_variable": {
      if (!model.programs) return { ok: false, message: "This model has no parametric assembly programs." };
      const currentPrograms = Programs.safeParse(model.programs);
      if (!currentPrograms.success) return { ok: false, message: "Existing model program definitions are malformed." };
      const matching = currentPrograms.data.instances.filter((inst) =>
        (op.instanceKey ? inst.key === op.instanceKey : true) && (op.definitionKey ? inst.definition === op.definitionKey : true)
        && (op.instanceKey || op.definitionKey));
      if (!matching.length) return { ok: false, message: "Name an existing program instanceKey or definitionKey." };
      const updatedInstances = currentPrograms.data.instances.map((inst) => {
        if (!matching.some((m) => m.key === inst.key)) return inst;
        const rest = (inst.arguments ?? []).filter((arg) => arg.name !== op.variable);
        return { ...inst, arguments: [...rest, { name: op.variable, value: op.value }] };
      });
      const updated = Programs.safeParse({ definitions: currentPrograms.data.definitions, instances: updatedInstances });
      if (!updated.success) return { ok: false, message: `Invalid program variable update: ${updated.error.issues[0]?.message ?? "malformed"}.` };
      const matchedKeys = matching.map((m) => m.key);
      const belongsToKey = (id: string | undefined, key: string) =>
        Boolean(id && new RegExp(`^prog\\.${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:-\\d+)?(?:\\.|$)`).test(id));
      const oldFormIds = (model.forms ?? []).filter((f) => matchedKeys.some((key) => belongsToKey(f.id, key) || belongsToKey(f.assemblyId, key))).map((f) => f.id);
      const blocked = refuseAnyConfirmed(origin, oldFormIds, op.acknowledge);
      if (blocked) return blocked;
      const levels = model.levels?.length ? model.levels : [{ id: "level-1", name: "Ground", base: 0, height: model.walls[0]?.height ?? 3.2 }];
      const top = Math.max(...levels.map((l) => l.base + l.height));
      const compiled = compileProgramsToForms(
        { definitions: updated.data.definitions, instances: updated.data.instances.filter((i) => matchedKeys.includes(i.key)) },
        levels, top, provenance,
      );
      if (compiled.issues.length) return { ok: false, message: compiled.issues[0] };
      const oldFormSet = new Set(oldFormIds);
      const oldAssemblySet = new Set((model.assemblies ?? []).filter((a) => matchedKeys.some((key) => belongsToKey(a.id, key))).map((a) => a.id));
      const next = structuredClone(model);
      next.programs = updated.data;
      next.forms = [...(next.forms ?? []).filter((f) => !oldFormSet.has(f.id)), ...compiled.forms];
      next.assemblies = [...(next.assemblies ?? []).filter((a) => !oldAssemblySet.has(a.id)), ...compiled.assemblies];
      if (compiled.elementMaterials.length || (next.elementMaterials ?? []).some((m) => oldFormSet.has(m.elementId))) {
        next.elementMaterials = [...(next.elementMaterials ?? []).filter((m) => !oldFormSet.has(m.elementId)), ...compiled.elementMaterials];
      }
      const targets = [...new Set([...oldFormIds, ...oldAssemblySet, ...compiled.forms.map((f) => f.id), ...compiled.assemblies.map((a) => a.id), "programs"])];
      return { ok: true, model: next, targets, summary: `Set program variable ${op.variable} to ${op.value} on ${matchedKeys.join(", ")}.` };
    }
    case "set_render_settings": {
      const settings = Object.fromEntries(Object.entries(op).filter(([key, value]) => key !== "kind" && value !== undefined));
      if (!Object.keys(settings).length) {
        return { ok: false, message: "Specify at least one render setting, such as lightingPreset, preferredView or cameraComposition." };
      }
      const next = { ...model, sceneSettings: { ...model.sceneSettings, ...settings } };
      const summaryParts = [
        op.lightingPreset ? `preset ${op.lightingPreset}` : null,
        op.sunAzimuthDeg !== undefined ? `azimuth ${op.sunAzimuthDeg}°` : null,
        op.sunElevationDeg !== undefined ? `elevation ${op.sunElevationDeg}°` : null,
        op.exposure !== undefined ? `exposure ${op.exposure}` : null,
        op.preferredView ? `view ${op.preferredView}` : null,
        op.cameraComposition ? "camera composition" : null,
      ].filter(Boolean);
      return { ok: true, model: next, targets: ["sceneSettings"], summary: `Configured render settings (${summaryParts.join(", ")}).` };
    }
    case "transform_form": {
      const form = model.forms?.find((item) => item.id === op.formId);
      if (!form) return { ok: false, message: `No form ${op.formId}.` };
      const blocked = refuseConfirmed(origin, form.id, op.acknowledge);
      if (blocked) return blocked;
      const pivot = op.pivot ?? formCenter(form);
      const [dx, dy, dz] = op.translate ?? [0, 0, 0];
      const angle = ((op.rotationDeg ?? 0) * Math.PI) / 180;
      const scale = op.scale ?? 1;
      const cos = Math.cos(angle) * scale;
      const sin = Math.sin(angle) * scale;
      const tp = ([x, y]: P): P => {
        const lx = (op.mirror === "x" ? -(x - pivot[0]) : x - pivot[0]);
        const ly = (op.mirror === "y" ? -(y - pivot[1]) : y - pivot[1]);
        return [
          Number((pivot[0] + lx * cos - ly * sin + dx).toFixed(4)),
          Number((pivot[1] + lx * sin + ly * cos + dy).toFixed(4)),
        ];
      };
      const rotDelta = op.rotationDeg ?? 0;
      const transformed = transformFormGeometry(form, tp, { dz, rotDelta, scale, mirror: op.mirror });
      return replaceForm(model, form.id, transformed, `Transformed ${form.label}.`, { origin, acknowledge: op.acknowledge, provenance });
    }
    case "array_form": {
      const form = model.forms?.find((item) => item.id === op.formId);
      if (!form) return { ok: false, message: `No form ${op.formId}.` };
      const blocked = refuseConfirmed(origin, form.id, op.acknowledge);
      if (blocked) return blocked;
      if (op.mode === "linear" && !op.step) return { ok: false, message: "Linear array requires step: [dx, dy, dz?]." };
      if (op.mode === "radial" && op.stepDeg === undefined) return { ok: false, message: "Radial array requires stepDeg." };
      const baseCenter = formCenter(form);
      const radialPivot = op.center ?? baseCenter;
      const asInstances = op.asInstances !== false;
      if (asInstances) {
        const instances: NonNullable<ParametricForm["instances"]> = [];
        const existingIds = new Set((form.instances ?? []).map((inst) => inst.id));
        for (let i = 1; i < op.count; i++) {
          const id = `${form.id}-arr-${i}`;
          if (existingIds.has(id)) return { ok: false, message: `Instance id ${id} already exists.` };
          const s = op.scaleStep ? Math.pow(op.scaleStep, i) : undefined;
          if (op.mode === "linear") {
            const [sx, sy, sz = 0] = op.step!;
            instances.push({ id, at: [sx * i, sy * i, sz * i], ...(s ? { scale: s } : {}) });
          } else {
            const rad = ((op.stepDeg ?? 0) * i * Math.PI) / 180;
            const r = op.radius ?? Math.hypot(baseCenter[0] - radialPivot[0], baseCenter[1] - radialPivot[1]);
            const startAng = Math.atan2(baseCenter[1] - radialPivot[1], baseCenter[0] - radialPivot[0]);
            const targetX = radialPivot[0] + r * Math.cos(startAng + rad);
            const targetY = radialPivot[1] + r * Math.sin(startAng + rad);
            instances.push({
              id,
              at: [Number((targetX - baseCenter[0]).toFixed(4)), Number((targetY - baseCenter[1]).toFixed(4)), 0],
              rotation: ((op.stepDeg ?? 0) * i),
              ...(s ? { scale: s } : {}),
            });
          }
        }
        const original: NonNullable<ParametricForm["instances"]> =
          form.kind === "component" && form.component.type === "landscape"
            ? [{ id: nextId(elementIds(model), `${form.id.slice(0, 48)}-base`), at: [0, 0, 0] }] : [];
        const merged = [...(form.instances?.length ? form.instances : original), ...instances].slice(0, 1000);
        return replaceForm(model, form.id, { ...form, instances: merged }, `Arrayed ${form.label} into ${op.count} instanced copies.`, { origin, acknowledge: op.acknowledge, provenance });
      }
      // Standalone semantic copies when independent editability per member is needed.
      if ((model.forms?.length ?? 0) + (op.count - 1) > 160) {
        return { ok: false, message: "Standalone array exceeds the 160-form model limit; omit asInstances or set asInstances: true for instanced repetition." };
      }
      const next = structuredClone(model);
      const taken = new Set(elementIds(model));
      const newIds: string[] = [];
      const baseMat = model.elementMaterials?.find((m) => m.elementId === form.id);
      for (let i = 1; i < op.count; i++) {
        const cid = `${form.id}-copy-${i}`;
        if (taken.has(cid)) return { ok: false, message: `Copy id ${cid} already exists.` };
        taken.add(cid);
        const s = op.scaleStep ? Math.pow(op.scaleStep, i) : 1;
        let dx = 0, dy = 0, dz = 0, rotDeg = 0;
        if (op.mode === "linear") {
          dx = op.step![0] * i;
          dy = op.step![1] * i;
          dz = (op.step![2] ?? 0) * i;
        } else {
          rotDeg = (op.stepDeg ?? 0) * i;
          const rad = (rotDeg * Math.PI) / 180;
          const r = op.radius ?? Math.hypot(baseCenter[0] - radialPivot[0], baseCenter[1] - radialPivot[1]);
          const startAng = Math.atan2(baseCenter[1] - radialPivot[1], baseCenter[0] - radialPivot[0]);
          dx = radialPivot[0] + r * Math.cos(startAng + rad) - baseCenter[0];
          dy = radialPivot[1] + r * Math.sin(startAng + rad) - baseCenter[1];
        }
        const angle = (rotDeg * Math.PI) / 180;
        const c = Math.cos(angle) * s, sn = Math.sin(angle) * s;
        const tp = ([x, y]: P): P => [
          Number((baseCenter[0] + (x - baseCenter[0]) * c - (y - baseCenter[1]) * sn + dx).toFixed(4)),
          Number((baseCenter[1] + (x - baseCenter[0]) * sn + (y - baseCenter[1]) * c + dy).toFixed(4)),
        ];
        const clone = transformFormGeometry({ ...structuredClone(form), id: cid, label: `${form.label} ${i + 1}`, instances: undefined, levelId: dz !== 0 ? undefined : form.levelId }, tp, { dz, rotDelta: rotDeg, scale: s });
        const checked = FormSchema.safeParse({ ...clone, provenance });
        if (!checked.success) return { ok: false, message: `Array copy ${i}: ${checked.error.issues[0]?.message ?? "invalid"}.` };
        next.forms = [...(next.forms ?? []), checked.data];
        if (baseMat) next.elementMaterials = [...(next.elementMaterials ?? []), { elementId: cid, material: baseMat.material, color: baseMat.color }];
        newIds.push(cid);
      }
      return { ok: true, model: next, targets: newIds, summary: `Created ${newIds.length} standalone arrayed copies of ${form.label}.` };
    }
    case "boolean_form": {
      const form = model.forms?.find((item) => item.id === op.formId);
      if (!form || form.kind !== "extrude") {
        return { ok: false, message: "boolean_form operates on an existing extrude formId." };
      }
      const blocked = refuseConfirmed(origin, form.id, op.acknowledge);
      if (blocked) return blocked;
      if (Boolean(op.toolFormId) === Boolean(op.cutterOutline) || op.toolFormId === op.formId || (op.removeToolForm && !op.toolFormId)) {
        return { ok: false, message: "Supply exactly one independent toolFormId or cutterOutline. Only a toolFormId can be removed." };
      }
      const toolForm = op.toolFormId ? model.forms?.find((item) => item.id === op.toolFormId) : undefined;
      if (op.toolFormId && (!toolForm || toolForm.kind !== "extrude")) {
        return { ok: false, message: `toolFormId "${op.toolFormId}" must reference an existing extrude form.` };
      }
      const straight = (solid: Extract<ParametricForm, { kind: "extrude" }>) =>
        same(solid.taper ?? 1, 1) && same(solid.twist ?? 0, 0) && !solid.bevel && !solid.thickness && !solid.clip?.length;
      let base = form.base, top = form.base + form.height;
      if (toolForm?.kind === "extrude") {
        if (!straight(form) || !straight(toolForm) || toolForm.instances?.length) {
          return { ok: false, message: "Two-form planar Boolean needs straight extrusions and a single cutter. Use cutterOutline to edit a tapered or twisted base profile." };
        }
        const bottom = toolForm.base, end = bottom + toolForm.height;
        if (form.instances?.length) return { ok: false, message: "Select an individual extrusion before a two-solid operation." };
        if (op.operation === "intersection") {
          base = Math.max(base, bottom);
          top = Math.min(top, end);
          if (top - base <= 1e-6) return { ok: false, message: "These solids have no vertical overlap." };
        } else if (op.operation === "union" && (!same(base, bottom) || !same(top, end))) {
          if (bottom > top || end < base || polygon.xor([form.outline, ...(form.holes ?? [])], [toolForm.outline, ...(toolForm.holes ?? [])]).length)
            return { ok: false, message: "A single extruded union requires matching spans or the same profile without a vertical gap." };
          base = Math.min(base, bottom);
          top = Math.max(top, end);
        } else if (op.operation === "difference" && (bottom > base + 1e-6 || end < top - 1e-6)) {
          return { ok: false, message: "A difference cutter must span the full subject height." };
        }
        if (!same(base, form.base) && (form.levelId || form.restsOn))
          return { ok: false, message: "This operation would detach the subject from its level or support." };
        if (op.removeToolForm && model.forms?.some((item) => item.restsOn === toolForm.id)) {
          return { ok: false, message: "The cutter supports other forms. Preserve it or move its dependents before removal." };
        }
      }
      const toolPoly: MultiPolygon | null = toolForm && toolForm.kind === "extrude"
        ? [[toolForm.outline, ...(toolForm.holes ?? [])]]
        : op.cutterOutline
          ? [[op.cutterOutline]]
          : null;
      if (!toolPoly) return { ok: false, message: "Provide cutterOutline or toolFormId for boolean_form." };
      const subjectPoly: MultiPolygon = [[form.outline, ...(form.holes ?? [])]];
      const resultPoly = op.operation === "union"
        ? polygon.union(subjectPoly, toolPoly)
        : op.operation === "difference"
          ? polygon.difference(subjectPoly, toolPoly)
          : polygon.intersection(subjectPoly, toolPoly);
      if (!resultPoly.length) {
        return { ok: false, message: `Boolean ${op.operation} produced an empty shape on ${form.id}.` };
      }
      if (resultPoly.length !== 1) {
        return { ok: false, message: "Planar Boolean produced separate islands. Create individual extrusions to keep every part." };
      }
      const [outline, ...holes] = resultPoly[0].map((ring) => ring.slice(0, -1));
      const nextFormCandidate = {
        ...form, base, height: top - base,
        outline,
        holes,
      };
      const updated = replaceForm(model, form.id, nextFormCandidate, `Applied Boolean ${op.operation} to ${form.label}.`, { origin, acknowledge: op.acknowledge, provenance });
      if (!updated.ok) return updated;
      let nextModel = updated.model;
      const targets = new Set(updated.targets);
      if (op.removeToolForm && toolForm) {
        const blockedTool = refuseConfirmed(origin, toolForm.id, op.acknowledge);
        if (blockedTool) return blockedTool;
        nextModel = {
          ...nextModel,
          forms: nextModel.forms?.filter((f) => f.id !== toolForm.id).map((f) => f.restsOn === toolForm.id ? { ...f, restsOn: undefined } : f),
          elementMaterials: nextModel.elementMaterials?.filter((m) => m.elementId !== toolForm.id),
        };
        targets.add(toolForm.id);
      }
      return { ok: true, model: nextModel, targets: [...targets], summary: updated.summary };
    }
  }
}

function formCenter(form: ParametricForm): P {
  const avg = (pts: readonly P[]): P => pts.length
    ? [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]
    : [0, 0];
  if (form.kind === "extrude") return avg(form.outline);
  if (form.kind === "sweep") return avg(form.spine.points);
  if (form.kind === "loft") return avg(form.profiles[0].outline);
  if (form.kind === "mesh") return avg(form.vertices.map(([x, y]) => [x, y] as P));
  return form.center;
}

function transformFormGeometry(
  form: ParametricForm,
  tp: (pt: P) => P,
  opts: { dz: number; rotDelta: number; scale: number; mirror?: "x" | "y" },
): ParametricForm {
  const flip = opts.mirror !== undefined;
  const base = form.base + opts.dz;
  const levelId = Math.abs(opts.dz) > 1e-6 ? undefined : form.levelId;
  const [sx, sy] = tp([0, 0]);
  const [ex, ey] = tp([1, 0]);
  const movedXyOrRot = Math.abs(sx) > 1e-5 || Math.abs(sy) > 1e-5 || Math.abs(ex - 1) > 1e-5 || Math.abs(ey) > 1e-5 || Math.abs(opts.rotDelta) > 1e-5 || flip || Math.abs(opts.scale - 1) > 1e-5;
  const restsOn = Math.abs(opts.dz) > 1e-6 || movedXyOrRot ? undefined : form.restsOn;
  switch (form.kind) {
    case "extrude": {
      const outline = flip ? [...form.outline.map(tp)].reverse() : form.outline.map(tp);
      const holes = form.holes?.map((h) => (flip ? [...h.map(tp)].reverse() : h.map(tp)));
      return { ...form, base, levelId, restsOn, outline, ...(holes ? { holes } : {}), height: form.height * opts.scale };
    }
    case "sweep":
      return {
        ...form,
        base,
        levelId,
        restsOn,
        spine: { ...form.spine, points: form.spine.points.map(tp) } as Extract<ParametricForm, { kind: "sweep" }>["spine"],
        width: form.width * opts.scale,
        height: form.height * opts.scale,
        ...(form.endWidth ? { endWidth: form.endWidth * opts.scale } : {}),
        ...(form.endHeight ? { endHeight: form.endHeight * opts.scale } : {}),
        ...(form.repeat ? { repeat: form.repeat * opts.scale } : {}),
      };
    case "loft":
      return {
        ...form,
        base,
        levelId,
        restsOn,
        profiles: form.profiles.map((p) => ({
          ...p,
          elevation: p.elevation * opts.scale,
          outline: flip ? [...p.outline.map(tp)].reverse() : p.outline.map(tp),
        })),
        ...(form.thickness ? { thickness: form.thickness * opts.scale } : {}),
      };
    case "revolve":
      return {
        ...form,
        base,
        levelId,
        restsOn,
        center: tp(form.center),
        profile: form.profile.map(([r, z]) => [r * opts.scale, z * opts.scale]),
        ...(form.thickness ? { thickness: form.thickness * opts.scale } : {}),
      };
    case "mesh":
      return {
        ...form,
        base,
        levelId,
        restsOn,
        vertices: form.vertices.map(([x, y, z]) => {
          const [nx, ny] = tp([x, y]);
          return [nx, ny, Number((z * opts.scale).toFixed(4))] as [number, number, number];
        }),
      };
    case "component":
      return {
        ...form,
        base,
        levelId,
        restsOn,
        center: tp(form.center),
        rotation: ((((form.rotation + opts.rotDelta) % 360) + 360) % 360),
      };
  }
}

/**
 * Everything a selection covers. A storey covers what stands on it; a room covers its slab, walls and their openings;
 * a curve covers its walls. Anything else is covered only by its own id.
 */
export function selectionScope(model: Geometry, selection: readonly string[]): Set<string> {
  const scope = new Set(selection);
  for (const id of selection) {
    for (const member of model.editableMasses?.find((mass) => mass.id === id)?.memberIds ?? []) scope.add(member);
    const level = model.levels?.find((item) => item.id === id);
    if (level) {
      for (const wall of model.walls) if (wallOn(wall, level)) scope.add(wall.id);
      for (const list of [model.slabs, model.pergolas, model.columns] as ({ id: string; base: number; levelId?: string }[] | undefined)[]) {
        for (const item of list ?? []) if (item.levelId ? item.levelId === id : same(item.base, level.base)) scope.add(item.id);
      }
      for (const form of model.forms ?? []) if (form.levelId ? form.levelId === id : same(form.base, level.base)) scope.add(form.id);
      for (const stair of model.stairs ?? []) if (stair.fromLevelId === id || same(stair.base, level.base)) scope.add(stair.id);
      for (const room of model.rooms ?? []) if (room.levelId === id) scope.add(room.id);
    }
    const room = model.rooms?.find((item) => item.id === id);
    if (room) {
      if (room.slabId) scope.add(room.slabId);
      for (const wallId of room.wallIds) scope.add(wallId);
    }
    for (const wall of model.walls) if (wall.curveId === id) scope.add(wall.id);
    // An assembly covers its forms and every sub-assembly's forms.
    const assemblies = new Set<string>();
    const pending = (model.assemblies ?? []).some((item) => item.id === id) ? [id] : [];
    while (pending.length) {
      const current = pending.pop()!;
      if (assemblies.has(current)) continue;
      assemblies.add(current);
      for (const child of model.assemblies ?? []) if (child.parentId === current) pending.push(child.id);
    }
    for (const form of model.forms ?? []) if (form.assemblyId && assemblies.has(form.assemblyId)) scope.add(form.id);
  }
  // A form carries what stands on it: moving a drum moves its dome.
  for (const id of dependents(model.forms ?? [], [...scope])) scope.add(id);
  for (const opening of model.openings) if (scope.has(opening.wallId)) scope.add(opening.id);
  return scope;
}

/** Ids of every element whose value differs between two models. Surfaces are reported as `surface:<name>`. */
export function changedTargets(before: Geometry, after: Geometry): string[] {
  const changed = new Set<string>();
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  keys.delete("revision");
  for (const key of keys) {
    const a = (before as Record<string, unknown>)[key];
    const b = (after as Record<string, unknown>)[key];
    if (key === "materials" || key === "surfaceMaterials") {
      for (const surface of ["floor", "walls", "ceiling", "roof"] as const) {
        if (before[key]?.[surface] !== after[key]?.[surface]) changed.add(`surface:${surface}`);
      }
      continue;
    }
    const identified = (list: unknown) => Array.isArray(list) && list.every((item) => item !== null && typeof item === "object" && ("id" in item || "elementId" in item));
    if ((Array.isArray(a) || Array.isArray(b)) && (identified(a) || a === undefined) && (identified(b) || b === undefined)) {
      const itemsA = new Map(((a ?? []) as Record<string, unknown>[]).map((item) => [String(item.id ?? item.elementId), JSON.stringify(item)]));
      const itemsB = new Map(((b ?? []) as Record<string, unknown>[]).map((item) => [String(item.id ?? item.elementId), JSON.stringify(item)]));
      for (const id of new Set([...itemsA.keys(), ...itemsB.keys()])) if (itemsA.get(id) !== itemsB.get(id)) changed.add(id);
      continue;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) changed.add(key);
  }
  return [...changed];
}

/**
 * Applies operations in order. The plan is atomic: if any operation is refused, or the change would touch an
 * element outside that operation's targets, or the result is invalid, the model is returned unchanged.
 */
export function applyOperations(model: Geometry, operations: ModelOperation[], options: { selection?: readonly string[]; provenance?: "confirmed" | "proposed" } = {}): OperationResult {
  let current = model;
  const scope = options.selection?.length ? selectionScope(model, options.selection) : null;
  const applied: AppliedOperation[] = [];
  const refusals: OperationRefusal[] = [];

  for (const [index, op] of operations.entries()) {
    const step = applyOne(current, op, model, options.provenance ?? "confirmed");
    if (!step.ok) {
      refusals.push({ index, message: step.message, needsConfirmation: step.needsConfirmation ?? false, elementIds: step.elementIds ?? [] });
      break;
    }
    if (scope) {
      // Selected-element editing: a change may only touch what the selection covers (and new elements it creates).
      const existing = new Set(["roof", "facade", "surface:floor", "surface:walls", "surface:ceiling", "surface:roof",
        ...elementIds(model), ...model.openings.map((item) => item.id), ...(model.levels ?? []).map((item) => item.id), ...(model.rooms ?? []).map((item) => item.id),
        ...(model.editableMasses ?? []).flatMap(({ id, memberIds }) => [id, ...memberIds])]);
      const outside = step.targets.filter((id) => existing.has(id) && !scope.has(id));
      if (outside.length) {
        refusals.push({ index, message: `Outside the selection: ${outside.slice(0, 4).join(", ")}${outside.length > 4 ? "…" : ""}.`, needsConfirmation: false, elementIds: outside });
        break;
      }
    }
    const allowed = new Set(step.targets);
    const stray = changedTargets(current, step.model).filter((id) => !allowed.has(id));
    if (stray.length > 0) {
      refusals.push({ index, message: `Refused: this change would also alter ${stray.join(", ")}.`, needsConfirmation: false, elementIds: stray });
      break;
    }
    current = step.model;
    applied.push({ index, kind: op.kind, summary: step.summary, targets: step.targets });
  }

  if (refusals.length > 0) return { ok: false, refusals };
  const validation = validateGeometry(current);
  if (!validation.ok) {
    return { ok: false, refusals: [{ index: -1, message: validation.errors[0]?.message ?? "The change would make the model invalid.", needsConfirmation: false, elementIds: [] }] };
  }
  const schemaCheck = Geometry.safeParse(current);
  if (!schemaCheck.success) {
    return { ok: false, refusals: [{ index: -1, message: schemaCheck.error.issues[0]?.message ?? "The resulting model exceeds canonical schema limits.", needsConfirmation: false, elementIds: [] }] };
  }
  return { ok: true, model: { ...current, revision: (model.revision ?? 0) + 1 }, applied };
}

/** A compact, id-keyed description of the model for the language model to refer to. Rooms are the slabs, labelled by space. */
export function describeModel(model: Geometry): string {
  const walls = model.walls.map((wall) => `wall ${wall.id}${wall.spaceId ? ` (space ${wall.spaceId})` : ""}${wall.levelId ? ` on ${wall.levelId}` : ""}: (${wall.a[0]}, ${wall.a[1]}) to (${wall.b[0]}, ${wall.b[1]}), height ${wall.height}${wall.glazed ? ", glazed" : ""}${wall.provenance === "confirmed" ? ", confirmed" : ""}`);
  const wallWithArcs = walls.map((description, i) => model.walls[i].curveOffset
    ? `${description}, curve offset ${model.walls[i].curveOffset}, arc length ${Number(wallPath(model.walls[i], model.units).length.toFixed(3))}`
    : description);
  const openings = model.openings.map((item) => `opening ${item.id}: ${item.kind} on wall ${item.wallId}, offset ${item.offset}, width ${item.width}, height ${item.height}, sill ${item.sill}${item.assembly ? `, ${item.assembly} assembly` : ""}${item.recess !== undefined ? `, recess ${item.recess}` : ""}`);
  const rooms = (model.slabs ?? []).map((slab) => slab.role === "roof"
    ? `roof slab ${slab.id}: "${slab.label}", top ${slab.base}, thickness ${slab.thickness}, outline ${slab.outline.map(([x, y]) => `(${x},${y})`).join(" ")}`
    : `room slab ${slab.id}: "${slab.label}" (space ${slab.spaceId}), base ${slab.base}${slab.provenance === "confirmed" ? ", confirmed" : ""}`);
  const stairs = (model.stairs ?? []).map((stair) => `stair ${stair.id}: "${stair.label}" from ${stair.fromLevelId ?? `base ${stair.base}`} to ${stair.toLevelId ?? `top ${stair.top}`}${stair.provenance === "confirmed" ? ", confirmed" : ""}`);
  const pergolas = (model.pergolas ?? []).map((item) => `pergola ${item.id}: "${item.label}", height ${item.height}, ends a (${item.path[0].map((v) => +v.toFixed(2)).join(", ")}) and b (${item.path[item.path.length - 1].map((v) => +v.toFixed(2)).join(", ")})`);
  const pointsText = (points: readonly (readonly number[])[]) => points.map((point) => `(${point.join(",")})`).join(" ");
  const forms = (model.forms ?? []).map((form) => form.kind === "sweep"
    ? `${form.role} sweep ${form.id}: "${form.label}", ${form.spine.curve} points ${pointsText(form.spine.points)}, width ${form.width}${form.endWidth !== undefined ? ` to ${form.endWidth}` : ""}, height ${form.height}${form.endHeight !== undefined ? ` to ${form.endHeight}` : ""}${form.repeat !== undefined ? `, repeat ${form.repeat}` : ""}, base ${form.base}${form.levelId ? ` on ${form.levelId}` : ""}${form.provenance === "confirmed" ? ", confirmed" : ""}`
    : form.kind === "loft"
      ? `${form.role} loft ${form.id}: "${form.label}", profiles ${form.profiles.map((profile, profileIndex) => `${profileIndex} at ${profile.elevation}: ${pointsText(profile.outline)}`).join("; ")}, base ${form.base}${form.levelId ? ` on ${form.levelId}` : ""}${form.provenance === "confirmed" ? ", confirmed" : ""}`
      : form.kind === "component"
        ? `${form.role} component ${form.id}: "${form.label}", ${Object.entries(form.component).map(([key, value]) => `${key} ${Array.isArray(value) ? JSON.stringify(value) : value}`).join(", ")}, center (${form.center.join(",")}), rotation ${form.rotation}, base ${form.base}${form.restsOn ? `, rests on ${form.restsOn}` : ""}${form.assemblyId ? `, in assembly ${form.assemblyId}` : ""}${form.provenance === "confirmed" ? ", confirmed" : ""}`
      : form.kind === "extrude"
        ? `${form.role} extrude ${form.id}: "${form.label}", outline ${pointsText(form.outline)}, height ${form.height}${form.taper ? `, taper ${form.taper}` : ""}${form.twist ? `, twist ${form.twist}` : ""}${form.thickness ? `, thickness ${form.thickness}` : ""}, base ${form.base}${form.instances?.length ? `, ${form.instances.length} instances` : ""}${form.provenance === "confirmed" ? ", confirmed" : ""}`
      : form.kind === "mesh"
        ? `${form.role} custom-mesh ${form.id}: "${form.label}", ${form.vertices.length} vertices, ${form.indices.length / 3} triangles (non-semantic mesh${form.sourceProgram ? `, source ${form.sourceProgram}` : ""}), base ${form.base}${form.provenance === "confirmed" ? ", confirmed" : ""}`
        : `${form.role} revolve ${form.id}: "${form.label}", center (${form.center.join(",")}), profile ${pointsText(form.profile)}, angle ${form.angle}, base ${form.base}${form.levelId ? ` on ${form.levelId}` : ""}${form.provenance === "confirmed" ? ", confirmed" : ""}`);
  const assemblies = (model.assemblies ?? []).map((item) => `assembly ${item.id}: "${item.label}", ${item.role}${item.parentId ? `, part of ${item.parentId}` : ""}`);
  const programs = ((model.programs?.instances ?? []) as { key?: string; definition?: string; arguments?: { name?: string; value?: number }[] }[])
    .map((inst) => `program instance ${inst.key ?? "?"} (definition ${inst.definition ?? "?"})${inst.arguments?.length ? `: args ${inst.arguments.map((a) => `${a.name}=${a.value}`).join(", ")}` : ""}`);
  const levels = (model.levels ?? []).map((level) => `level ${level.id}: "${level.name}", base ${level.base}, height ${level.height}`);
  const roomList = (model.rooms ?? []).map((room) => `room ${room.id}: "${room.label}" on ${room.levelId}, ${room.wallIds.length} walls${room.provenance === "confirmed" ? ", confirmed" : ""}`);
  const curves = [...new Set(model.walls.flatMap((wall) => (wall.curveId ? [wall.curveId] : [])))].map((id) => {
    const walls = model.walls.filter((wall) => wall.curveId === id);
    return `curve ${id}: ${walls.length} walls${walls.every((wall) => wall.glazed) ? ", glazed" : ""}`;
  });
  return [
    `units: ${model.units}`,
    `roof: ${model.roof.kind}, pitch ${model.roof.pitchDeg} degrees`,
    `materials: floor ${model.materials.floor}, walls ${model.materials.walls}, ceiling ${model.materials.ceiling}, roof ${model.materials.roof}`,
    `surfaces you can change with set_surface_material: floor, walls, ceiling, roof`,
    `façade (set_facade): ${Object.entries(facadeFor(model.design?.styles, model.facade ?? {})).map(([key, value]) => `${key} ${value}`).join(", ")}${model.facade?.provenance === "confirmed" ? ", confirmed" : ""}`,
    ...levels,
    ...assemblies,
    ...programs,
    ...roomList,
    ...curves,
    ...rooms,
    ...wallWithArcs,
    ...openings,
    ...stairs,
    ...pergolas,
    ...forms,
  ].join("\n");
}

/**
 * Makes an AI plan safe to show and apply. Any operation that does not validate is dropped and named in
 * `unsupported`; any acknowledgement the model wrote is removed, because only the user can agree to change
 * confirmed architecture. The plan is never applied here.
 */
export function sanitisePlan(plan: OperationPlan): OperationPlan {
  const operations: WireOperation[] = [];
  const unsupported = [...plan.unsupported];
  plan.operations.forEach((wire, index) => {
    const stripped: WireOperation = { ...wire, acknowledge: undefined };
    const checked = normaliseOperation(stripped);
    if (checked.ok) operations.push(stripped);
    else unsupported.push(`Operation ${index + 1} was left out: ${checked.message}`);
  });
  return {
    operations,
    summary: plan.summary.slice(0, 300),
    unsupported: unsupported.slice(0, 5).map((item) => item.slice(0, 200)),
  };
}

export const INTERPRETER_SYSTEM = [
  "You translate an architect's request into operations on an existing building model.",
  "Output JSON only: {\"operations\": [...], \"summary\": \"...\", \"unsupported\": [...]}.",
  "For existing elements use only listed ids. Give new elements fresh ids that later operations in the same transaction can reference. Lengths are in the model's units.",
  "Each operation has a kind from the allowed list and only the fields that kind needs.",
  "Storeys: set_level_height, add_level (copyFromLevelId to repeat a storey's layout), rename_level. Rooms: move_room_vertex moves one corner by index. Curved or straight glazing: set_glazing with a curveId or a wallId. Openings: set_opening. Pergolas: extend_pergola by a length at end a or b. Stairs: connect_stair between two storeys.",
  "Add a native glazed or curved wall with add_wall, giving a, b, thickness, height, optionally levelId, glazed, and curveOffset (signed midpoint offset, at most half the chord). Add openings by distance along the host wall's arc.",
  "Use optional assembly (open, glazed or solid) and recess on add_opening or set_opening. Recess is signed from the wall centre plane and cannot exceed half its thickness. For a specified door swing, hinge is start or end and side is left or right when tracing the host wall from a to b.",
  "Parametric forms: add_form creates a bounded sweep (spineCurve and points, width, height, optional endWidth/endHeight/repeat), loft (profiles with corresponding outlines), or revolve (center, profile, angle). Give every new form a fresh id and a useful role and label. set_form_parameter edits a numeric dimension; profile_elevation requires profileIndex. move_form_point edits a sweep control point, a loft vertex (requires profileIndex), or a revolve profile point. remove_form deletes one form. Never add executable code.",
  "Parametric components (domes, drums, towers, arcades, gateways, vaults, plinths, colonnades, spires, mouldings, screens, buttresses): change one parameter with set_component, giving formId, field and a number in value, a named choice in option (dome profile, arch shape, column order, screen pattern, cap) or a flag. \"Change this arch to ogee\" is set_component with field arch and option ogee; \"make the dome bulbous\" is field shape with option onion. Detail: \"flute these columns\" is field fluted with flag true; \"give the portico a pediment\" is field pediment with a height in value (the colonnade needs an entablature); \"deepen this portal with receding arches\" is field layers (0–4) and depth; \"frame this arch\" is field framed; a gateway's \"depth\" is its recess.",
  "A seating block is one selectable component. Change its rows, rowSpacing, stepHeight, seatSpacing, seatWidth, seatDepth, seatHeight, aisleWidth, width (straight), ring or sweep (curved) with set_component. Only edit the selected block. Individual seats and disconnected row ranges do not have separate edit operations.",
  "Façade articulation applies to every exterior wall: set_facade with facadeField and option, value or flag. Fields: head and doorHead (an arch shape), surround and doorSurround (none, band, architrave, alfiz, hood, aedicule, frame, archivolt), sill (none, slab, bracketed), keystone, voussoirs (flags), reveal (metres), glazing (plain, cross, grid, tracery, lattice, louvred), plinth (metres), stringCourse (flag), cornice (none, band, corbelled, classical, chhajja, parapet, crenellated), pilasters (none, bays, corners), niches (none, arched, panel), rustication (flag), joints and fins (metres), spandrels (flag). \"Make the windows pointed\" is set_facade head pointed; \"add a cornice\" is cornice classical or band as the style suggests.",
  "Add a named architectural element with add_concept: concept is a library id (chhatri, minaret, portico, rotunda, pavilion, colonnade, arcade, jaali, onion-dome, flying-buttress and others in architecturalKnowledge), center its plan position, optional size in metres, rotation, option for an arch shape or profile, and restsOn the id of the form it stands on (a chhatri on a roof terrace stands on a level: give levelId and base instead). Studio builds its parts and seats them on one another.",
  "Add a wing, setback terrace, or detached pavilion with add_mass (outline, optional fromLevelId/toLevelId, roof flat/barrel/shell, setback, glazed, bay). Instantiate an existing modular assembly definition with add_program, or update a program's variable with set_program_variable (instanceKey/definitionKey, variable, value) without altering unrelated elements.",
  "architecturalKnowledge, when given, describes the terms in the request and the selected elements: use it to choose operations that keep the existing design language. To make a design more of a style, change the elements its profile names (arch shapes, profiles, ornament) rather than adding elements it lists as foreign. A question such as \"what is this called?\" needs no operation: answer it in summary from architecturalKnowledge.",
  "architecturalPrecedents, when given, is a documented building whose strategies match the model's language. For \"how can I improve this?\" propose operations that follow one of its strategies where this design lacks it, and name the precedent in summary; never copy its dimensions.",
  "When a selection is given, change only the selected elements and what they contain. Use wallId in set_facade for a selected exterior wall; when changing several walls provide one operation per wall. Omit wallId only for a requested building-wide façade change.",
  "A picked point gives [plan x, plan y, elevation] in model units on the named selected element. Use it to locate a request such as 'add a screen here'.",
  "Put in \"unsupported\" any part of the request no operation can express.",
  "Set acknowledge to true only when the user explicitly asked to change a confirmed element.",
].join(" ");

export type InterpreterCall = (request: { system: string; user: string }) => Promise<unknown>;

export type InterpretResult =
  | { ok: true; plan: OperationPlan; operations: ModelOperation[]; unsupported: string[] }
  | { ok: false; message: string };

/**
 * Asks the interpreter for a plan and validates it. It does not apply the plan: the caller shows the plan
 * and applies it with applyOperations after the user agrees. `call` is injected, so the request path, budget
 * and logging belong to the caller.
 */
export async function interpretRequest(model: Geometry, text: string, call: InterpreterCall): Promise<InterpretResult> {
  const raw = await call({ system: INTERPRETER_SYSTEM, user: `${describeModel(model)}\n\nRequest: ${text}` });
  const parsed = OperationPlan.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "The request could not be read as a plan. Nothing was changed." };
  const operations: ModelOperation[] = [];
  for (const wire of parsed.data.operations) {
    const normalised = normaliseOperation(wire);
    if (!normalised.ok) return { ok: false, message: `${normalised.message}. Nothing was changed.` };
    operations.push(normalised.operation);
  }
  return { ok: true, plan: parsed.data, operations, unsupported: parsed.data.unsupported };
}
