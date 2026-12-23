import { z } from "zod";
import { formClipPlane, formCurveKinds, formPoint3, formProfile, formRoles, loftProfileStages } from "../geometry/form-schema";
import { COMPONENT_TYPES, ComponentWire } from "../geometry/component-schema";
import { FacadeSpec } from "../geometry/facade-schema";
import { MATERIAL_NAMES, type MaterialName } from "../model/materials";
import { SceneSettingsInput } from "../geometry/scene-settings";

const coordinate = z.number().min(-500).max(500);
const point = z.tuple([coordinate, coordinate]);
const distance = z.number().positive().max(100);
const label = z.string().trim().min(1).max(60);
const source = z.number().int().min(0).max(3);
const spaceId = z.string().regex(/^[a-z0-9_-]{1,40}$/).describe("Stable id from the staged spatial program.");
export const MAX_CONSTRUCTION_LEVELS = 8;
const levelIndex = z.number().int().min(0).max(MAX_CONSTRUCTION_LEVELS - 1);
const side = z.enum(["front", "rear", "left", "right"]);
const visibleIn = z.array(source).max(4).optional();
const colour = z.string().regex(/^#[0-9a-f]{6}$/i);
import { COMPOSITIONS } from "../architecture/compositions";
import { BUILDABLE_IDS, PRINCIPLE_IDS, STYLE_IDS } from "../architecture/knowledge";
export { COMPOSITIONS };
/**
 * How an undrawn side is developed from the drawn front: continue its bay rhythm, mirror it (rear), a quieter
 * secondary rhythm, or leave it plain on purpose. A side the plan already gives openings is never changed.
 */
export const SIDE_TREATMENTS = ["continue", "mirror", "secondary", "plain"] as const;
const brief = z.string().trim().min(1).max(160);
/** The roof a composed mass carries. */
export const MASS_ROOFS = ["flat", "barrel", "shell", "none"] as const;
export const CONSTRUCTION_METHODS = ["perimeter-walls", "revolve", "sweep", "loft", "extrude", "mesh", "component", "repetition"] as const;
const ASSEMBLY = ["primary-mass", "secondary-mass", "envelope", "roof-system", "vertical-element", "circulation",
  "openings", "repetitive-detail", "ornament", "landscape"] as const;
/** Which assembly an element belongs to, and what it stands on: another element's label. */
const placement = { assembly: label.optional(), on: label.optional() };
const materialName = z.enum(MATERIAL_NAMES as [MaterialName, ...MaterialName[]]);
const finish = z.object({ material: materialName, color: colour.optional() });
const looseFinish = z.object({ material: z.string().trim().min(1).max(30), color: colour.optional() });

/** Jamb and opening side relative to the authored wall path from a to b. */
export const DoorSwing = z.object({ hinge: z.enum(["start", "end"]), side: z.enum(["left", "right"]) });
export const PaneGrid = z.object({ columns: z.number().int().min(1).max(12), rows: z.number().int().min(1).max(6) });
export type PaneGrid = z.infer<typeof PaneGrid>;
export const RoofDrainage = z.array(z.object({
  label, path: z.array(z.tuple([coordinate, coordinate])).min(2).max(16),
})).max(16);

const openingBase = z.object({
  kind: z.enum(["door", "window", "passage"]),
  offset: z.number().min(0).max(500), width: distance, height: distance, sill: z.number().min(0).max(30),
  assembly: z.enum(["open", "glazed", "solid"]).optional(),
  recess: z.number().min(-0.6).max(0.6).optional(),
  paneGrid: PaneGrid.nullable().optional().describe("Pane divisions."),
  swing: DoorSwing.optional(),
  visibleIn,
});
const opening = openingBase.extend({
  entrySteps: z.object({ rise: z.number().min(0.12).max(1.2), run: z.number().min(0.28).max(4) }).optional(),
});
const wallBase = z.object({
  thickness: z.number().min(0.08).max(2),
  curveOffset: coordinate.optional(),
  glazed: z.boolean().optional(),
  finish: finish.optional(),
  visibleIn,
});
const wall = wallBase.extend({
  openings: z.array(opening).max(16).optional(),
  openEdge: z.boolean().optional().describe("Slab edge without wall."),
  windowRun: z.object({
    count: z.number().int().min(2).max(16), offset: z.number().min(0).max(500),
    spacing: distance, width: distance, height: distance, recess: openingBase.shape.recess, sill: z.number().min(0).max(30), paneGrid: PaneGrid.nullable().optional(), visibleIn,
  }).optional().describe("Repeated glazing. First offset and pitch along wall."),
});
const partitionWall = z.object({
  thickness: z.number().min(0.08).max(2),
  curveOffset: coordinate.optional(),
  glazed: z.boolean().optional(),
  finish: looseFinish.optional(),
  visibleIn,
  openings: z.array(openingBase).max(16).optional(),
});

const formInstruction = z.object({
  label, kind: z.enum(["sweep", "loft", "revolve", "extrude", "mesh"]), role: z.enum(formRoles),
  level: levelIndex.optional(), offset: z.number().min(-40).max(400).optional(),
  curve: z.enum(formCurveKinds).optional(), points: z.array(point).min(2).max(24).optional(),
  section: z.array(point).min(3).max(24).optional(),
  elevations: z.array(coordinate).min(2).max(24).optional(),
  width: distance.optional(), height: distance.optional(), endWidth: distance.optional(), endHeight: distance.optional(), repeat: distance.optional(),
  twist: z.number().min(-720).max(720).optional(),
  taper: z.number().min(0.05).max(4).optional(),
  thickness: distance.optional(),
  bevel: z.number().min(0).max(2).optional(),
  profiles: z.array(formProfile).min(2).max(16).optional(), smooth: z.boolean().optional(), openEnds: z.boolean().optional(),
  profileStages: loftProfileStages.optional(), profilePivot: point.optional(),
  center: point.optional(),
  profile: z.array(point).min(2).max(32).optional(), angle: z.number().min(5).max(360).optional(),
  startAngle: z.number().min(-360).max(360).optional(),
  outline: z.array(point).min(3).max(64).optional(),
  holes: z.array(z.array(point).min(3).max(64)).max(16).optional(),
  offsetBy: z.number().min(-20).max(20).optional(),
  subtractOutlines: z.array(z.array(point).min(3).max(32)).max(8).optional(),
  vertices: z.array(formPoint3).min(3).max(2400).optional(),
  indices: z.array(z.number().int().min(0).max(2399)).min(3).max(7200).optional(),
  doubleSided: z.boolean().optional(),
  clip: z.array(formClipPlane).max(6).optional(),
  finish: finish.optional(), visibleIn, ...placement,
});

const programKey = z.string().regex(/^[a-z][a-z0-9]{0,8}$/);
const scalar = z.number().min(-1000).max(1000);
const exprString = z.string().trim().min(1).max(160);
const programPlacement = z.strictObject({
  key: programKey, definition: programKey, at: point, offset: coordinate.optional(),
  rotation: z.number().min(-360).max(360).optional(), scale: z.number().min(0.05).max(10).optional(),
  mirror: z.boolean().optional(),
  instanced: z.boolean().optional(),
  arguments: z.array(z.strictObject({ name: programKey, value: scalar.optional(), variable: programKey.optional(), expr: exprString.optional() })).max(8).optional(),
  linear: z.strictObject({ count: z.number().int().min(2).max(64), step: point }).optional(),
  radial: z.strictObject({ count: z.number().int().min(2).max(64), radius: z.number().min(0).max(200),
    step: z.number().min(1).max(180) }).optional(),
  pathArray: z.strictObject({
    curve: z.enum(formCurveKinds), points: z.array(point).min(2).max(24),
    elevations: z.array(coordinate).min(2).max(24).optional(),
    count: z.number().int().min(2).max(64), alignTangent: z.boolean().optional(),
  }).optional(),
  surfaceArray: z.strictObject({
    corners: z.array(formPoint3).length(4),
    uCount: z.number().int().min(2).max(24), vCount: z.number().int().min(2).max(24),
  }).optional(),
});
const bindingField = z.enum(["width", "height", "endWidth", "endHeight", "angle", "startAngle", "offset", "twist", "taper", "thickness", "repeat"]);
const programForm = formInstruction.omit({
  level: true, assembly: true, visibleIn: true, vertices: true, indices: true, doubleSided: true, clip: true,
  offsetBy: true, subtractOutlines: true,
}).extend({ role: z.string().max(30), finish: looseFinish.optional() });
export const Programs = z.strictObject({
  definitions: z.array(z.strictObject({
    key: programKey, label, role: z.enum(ASSEMBLY).optional(),
    variables: z.array(z.strictObject({ name: programKey, initial: scalar, min: scalar, max: scalar })).max(8).optional(),
    forms: z.array(z.strictObject({
      key: programKey, observed: z.boolean().optional(),
      form: programForm,
      bindings: z.array(z.strictObject({
        field: bindingField,
        variable: programKey.optional(), factor: scalar.optional(), add: scalar.optional(),
        expr: exprString.optional(),
      })).max(8).optional(),
    })).max(12).optional(),
    components: z.array(z.strictObject({
      key: programKey, observed: z.boolean().optional(),
      component: z.strictObject({
        type: z.enum(COMPONENT_TYPES),
        label, on: label.optional(), offset: coordinate.optional(), at: point, rotation: z.number().min(-360).max(360).optional(),
        shape: z.string().max(24).optional(), arch: z.string().max(24).optional(),
        radius: distance.optional(), height: distance.optional(), width: distance.optional(), length: distance.optional(),
        depth: distance.optional(), span: distance.optional(), rise: distance.optional(), thickness: distance.optional(),
        count: z.number().int().min(0).max(60).optional(), rows: z.number().int().min(1).max(64).optional(),
        springing: distance.optional(), pierWidth: distance.optional(), size: distance.optional(),
        rowSpacing: distance.optional(), stepHeight: z.number().min(0).max(10).optional(),
        seatSpacing: distance.optional(), seatWidth: distance.optional(), seatDepth: distance.optional(), seatHeight: distance.optional(),
        aisleWidth: z.number().min(0).max(20).optional(), cell: distance.optional(),
        columns: z.boolean().optional(), railing: z.boolean().optional(), framed: z.boolean().optional(),
        slopeDeg: z.number().min(-30).max(30).optional(), tiltDeg: z.number().min(-75).max(75).optional(),
        ring: distance.optional(), sweep: z.number().min(1).max(120).optional(),
      }),
    })).max(8).optional(),
    instances: z.array(programPlacement).max(12).optional(),
  })).max(12),
  instances: z.array(programPlacement.extend({
    level: levelIndex.optional(), assembly: label.optional(), visibleIn,
  })).max(12),
});

/** Metre-based construction instructions, separate from image coordinates and measured evidence. */
export const ConstructionPlan = z.object({
  title: label,
  referenceIntent: z.enum(["reconstruction", "inspiration", "reinterpretation", "concept", "presentation"]).optional()
    .describe("Reconstruction preserves geometry."),
  references: z.array(z.object({
    source, role: z.enum(["geometry", "appearance", "detail"]), side: side.nullable(),
    note: z.string().trim().min(1).max(200),
  })).max(4),
  referenceFeatures: z.array(z.object({
    source,
    label,
    kind: z.enum(["wall", "curved-wall", "door", "window", "passage", "slab", "void", "stair", "column", ...formRoles]),
    minimum: z.number().int().min(1).max(160).optional(),
    elevation: side.optional().describe("Wall or opening side."),
    level: levelIndex.optional(),
    elementLabel: label.optional().describe("Exact element name."),
  })).min(1).max(24).optional().describe("Visible features per geometry/detail source. Count bays per side and level."),
  /**
   * The construction strategy, decided before any geometry: what kind of structure this is, how it is composed,
   * and its hierarchy of assemblies with the method that builds each. Elements name their assembly.
   */
  strategy: z.object({
    typology: z.string().trim().min(1).max(80),
    composition: z.enum(COMPOSITIONS),
    primary: label.describe("Primary assembly name."),
    assemblies: z.array(z.object({
      name: label, parent: label.optional(), role: z.enum(ASSEMBLY), method: z.enum(CONSTRUCTION_METHODS),
      rationale: z.string().trim().max(160).optional(),
    })).min(1).max(24),
  }).optional(),
  /**
   * The design brief, decided before geometry: what the drawings settle, what is missing, the design language
   * (library style and principle ids) and how each undrawn side is developed from the front.
   */
  design: z.object({
    intent: z.string().trim().min(1).max(240),
    confirmed: z.array(brief).max(8), missing: z.array(brief).max(8),
    styles: z.array(z.enum(STYLE_IDS)).max(3), principles: z.array(z.enum(PRINCIPLE_IDS)).max(6),
    roofStrategy: brief, materialStrategy: brief,
    sides: z.object({ left: z.enum(SIDE_TREATMENTS), right: z.enum(SIDE_TREATMENTS), rear: z.enum(SIDE_TREATMENTS) }).partial().optional(),
    /** Façade grammar choices that differ from the style's defaults (opening heads, surrounds, cornice, niches). */
    facade: FacadeSpec.optional(),
  }).optional(),
  planRegistration: z.object({
    source,
    anchors: z.array(z.object({
      image: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]),
      model: point,
    })).min(3).max(6),
  }).optional(),
  levels: z.array(z.object({
    name: label, height: z.number().min(1.8).max(30),
    // Each perimeter entry starts the wall running to the next entry, including the closing wall.
    perimeter: z.array(wall.extend({ at: point })).min(3).max(32),
    partitions: z.array(partitionWall.extend({ a: point, b: point })).max(32).optional(),
    rooms: z.array(z.object({
      spaceId,
      label: label,
      outline: z.array(point).min(3).max(32).describe("Ordered wall-centreline corners on this storey; do not repeat the first point."),
    })).max(60).optional(),
    voids: z.array(z.array(point).min(3).max(24)).max(8).optional(),
    slabThickness: z.number().min(0.08).max(1.5),
    visibleIn,
  })).min(1).max(MAX_CONSTRUCTION_LEVELS),
  siteAreas: z.array(z.object({ spaceId, label, outline: z.array(point).min(3).max(32), level: levelIndex.optional(), finish: finish.optional() }))
    .max(16).optional().describe("Outdoor areas. At grade, use an outline outside the occupied floor plate. Above grade, use an exposed portion of the storey's slab outside its enclosed perimeter."),
  roof: z.object({
    kind: z.enum(["none", "flat", "shed", "gable"]), pitchDeg: z.number().min(0).max(60),
    slopeAxis: z.enum(["x", "y"]).optional(),
    finish: finish.optional(),
    voids: z.array(z.array(point).min(3).max(64)).max(8).optional().describe("Inside flat roof."),
    drainage: RoofDrainage.optional().describe("Explicit roof drainage paths in plan coordinates, ending at the modelled outlet. Omit when unspecified."),
    visibleIn,
  }),
  materials: z.object({ floor: colour, walls: colour, ceiling: colour, roof: colour }),
  surfaceMaterials: z.object({ floor: materialName, walls: materialName, ceiling: materialName, roof: materialName })
    .partial().optional().describe("Default finishes."),
  sceneSettings: SceneSettingsInput.optional().describe("Presentation only."),
  galleries: z.array(z.object({
    name: label, level: levelIndex, center: point, radius: distance, width: distance,
    startDeg: z.number().min(-360).max(360), sweepDeg: z.number().min(5).max(360),
    thickness: z.number().min(0.08).max(1), guard: z.enum(["inner", "outer", "both", "none"]),
    postSpacing: z.number().min(0.08).max(2).optional(), columnSpacing: z.number().min(1).max(12).optional(),
    finish: finish.optional(), railFinish: finish.optional(), visibleIn,
  })).max(8).optional().describe("Centreline radius, CCW from +x. Deck top at level."),
  stairs: z.array(z.object({
    name: label, from: levelIndex, path: z.array(point).min(2).max(24), width: distance, visibleIn,
    landing: label.optional().describe("Deck or bridge name at arrival."),
  })).max(24).optional(),
  columns: z.array(z.object({
    level: levelIndex, at: point, radius: z.number().min(0.06).max(3), visibleIn,
  })).max(80).optional(),
  pergolas: z.array(z.object({
    name: label, level: levelIndex, path: z.array(point).min(2).max(24),
    width: distance, height: z.number().min(2).max(15), visibleIn,
  })).max(12).optional(),
  forms: z.array(formInstruction).max(24).optional(),
  /** Locally defined reusable assemblies using the same form instructions and deterministic compiler. */
  programs: Programs.optional(),
  /**
   * The massing composition beyond the drawn storeys: wings, interlocking and additive blocks, stepped terraces
   * (setback per storey), cantilevered upper volumes (a mass starting above ground that overhangs), and voids
   * (subtract) cut through them for courtyards, loggias and light wells. Each spans storeys `from`..`to` of the
   * shared storey grid and gets real walls, a bay rhythm of windows, floor plates and its own roof: flat, a
   * barrel (continuous curved roof along its long axis) or a double-curved shell. Referenced walls retain their
   * geometry. A ground-level pavilion may explicitly be detached.
   */
  masses: z.array(z.object({
    label, outline: z.array(point).min(3).max(24), from: levelIndex, to: levelIndex,
    subtract: z.boolean().optional(),
    detached: z.boolean().optional(),
    setback: z.number().min(0).max(10).optional(),
    plateStep: z.object({
      shift: z.tuple([z.number().min(-10).max(10), z.number().min(-10).max(10)]).optional(),
      rotationDeg: z.number().min(-45).max(45).optional(),
      pivot: point,
    }).optional().describe("Cumulative change per storey above from. Setback is applied first, then rotation about pivot, then translation by shift in metres."),
    roof: z.enum(MASS_ROOFS).optional(), rise: z.number().min(0.5).max(40).optional(),
    topWallHeight: z.number().min(2.4).max(30).optional().describe("Height above top floor."),
    roofFinish: finish.optional(),
    entryEdge: z.number().int().min(0).max(23).optional(),
    glazed: z.boolean().optional(), bay: z.number().min(1.5).max(12).optional(),
    window: z.object({ width: z.number().min(0.4).max(6), height: z.number().min(0.4).max(12), sill: z.number().min(0).max(4) }).optional(),
    facadeEdges: z.array(z.object({
      edge: z.number().int().min(0).max(23),
      pattern: z.enum(["blank", "regular", "paired"]).optional(),
      glazed: z.boolean().optional(),
      finish: finish.optional(),
    })).max(24).optional().describe("Façade treatment by original outline edge index, including after plate transformations."),
    thickness: z.number().min(0.1).max(2).optional(),
    rationale: brief.optional(),
    finish: finish.optional(), visibleIn, ...placement,
  })).max(12).optional(),
  /**
   * Parametric architectural components: domes, drums, towers, arcades, gateways, vaults, plinths, colonnades,
   * spires, mouldings and screens. `on` seats one on another; `mirror` and `radial` repeat it symmetrically
   * about `about` (default: the centre of the ground floor).
   */
  components: z.array(ComponentWire.extend({
    label, ...placement,
    level: levelIndex.optional(), offset: z.number().min(-20).max(80).optional(),
    at: point, rotation: z.number().min(-360).max(360).optional(),
    mirror: z.enum(["none", "x", "y", "xy"]).optional(), radial: z.number().int().min(2).max(16).optional(), about: point.optional(),
    finish: finish.optional(), visibleIn,
  })).max(48).optional(),
  /**
   * Library elements placed by name (a chhatri, a minaret, a portico): Studio expands each into its components,
   * seated on one another, so the plan does not spell out every part.
   */
  concepts: z.array(z.object({
    concept: z.enum(BUILDABLE_IDS), label, ...placement,
    at: point, size: z.number().min(0.5).max(80).optional(), rotation: z.number().min(-360).max(360).optional(),
    level: levelIndex.optional(), offset: z.number().min(-20).max(80).optional(),
    mirror: z.enum(["none", "x", "y", "xy"]).optional(), radial: z.number().int().min(2).max(16).optional(), about: point.optional(),
    arch: z.string().max(24).nullable().optional(), shape: z.string().max(24).nullable().optional(), finish: finish.optional(), visibleIn,
  })).max(16).optional(),
  /**
   * Up to three alternatives to the default, only when the request asks for options or the drawings leave a
   * decisive choice open. Each changes named things on the same plan, so no further request is needed.
   */
  alternatives: z.array(z.object({
    name: label, rationale: brief,
    styles: z.array(z.string().max(40)).max(3).optional(),
    sides: z.object({ left: z.enum(SIDE_TREATMENTS), right: z.enum(SIDE_TREATMENTS), rear: z.enum(SIDE_TREATMENTS) }).partial().optional(),
    roof: z.enum(["none", "flat", "shed", "gable"]).optional(),
    changes: z.array(z.object({ label, arch: z.string().max(24).nullable().optional(), shape: z.string().max(24).nullable().optional(),
      scale: z.number().min(0.5).max(2).optional(), omit: z.boolean().optional() })).max(12),
  })).max(3).optional(),
  assumptions: z.array(z.string().trim().min(1).max(200)).max(12).default([]).describe("Design assumptions."),
});
export type ConstructionPlan = z.infer<typeof ConstructionPlan>;

/** The visible building can be staged and compiled in one tool call. */
export const ReferenceConstructionPlan = ConstructionPlan.omit({
  referenceIntent: true, alternatives: true, planRegistration: true, design: true, strategy: true, concepts: true, programs: true,
}).required({ referenceFeatures: true }).extend({
  levels: z.array(ConstructionPlan.shape.levels.element.extend({
    height: ConstructionPlan.shape.levels.element.shape.height.optional()
      .describe("Floor-to-floor metres. Omit only when Studio supplies a confirmed height for every floor."),
  })).min(1).max(MAX_CONSTRUCTION_LEVELS),
  forms: z.array(formInstruction.omit({ vertices: true, indices: true, clip: true, subtractOutlines: true })
    .extend({ kind: z.enum(["sweep", "loft", "revolve", "extrude"]) })).max(24).optional(),
});
