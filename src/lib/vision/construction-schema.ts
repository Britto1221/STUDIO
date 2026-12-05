import { z } from "zod";
import { formCurveKinds, formProfile, formRoles } from "../geometry/form-schema";
import { ComponentWire } from "../geometry/component-schema";
import { MATERIAL_NAMES, type MaterialName } from "../model/materials";

const coordinate = z.number().min(-500).max(500);
const point = z.tuple([coordinate, coordinate]);
const distance = z.number().positive().max(100);
const label = z.string().trim().min(1).max(60);
const source = z.number().int().min(0).max(3);
const levelIndex = z.number().int().min(0).max(7);
const side = z.enum(["front", "rear", "left", "right"]);
const visibleIn = z.array(source).max(4).optional();
const colour = z.string().regex(/^#[0-9a-f]{6}$/i);
export const COMPOSITIONS = ["axial-symmetric", "bilateral", "radial", "linear", "clustered", "courtyard", "stacked", "freeform", "asymmetric"] as const;
export const CONSTRUCTION_METHODS = ["perimeter-walls", "revolve", "sweep", "loft", "component", "repetition"] as const;
const ASSEMBLY = ["primary-mass", "secondary-mass", "envelope", "roof-system", "vertical-element", "circulation",
  "openings", "repetitive-detail", "ornament", "landscape"] as const;
/** Which assembly an element belongs to, and what it stands on: another element's label. */
const placement = { assembly: label.optional(), on: label.optional() };
const finish = z.object({ material: z.enum(MATERIAL_NAMES as [MaterialName, ...MaterialName[]]), color: colour.optional() });

const opening = z.object({
  kind: z.enum(["door", "window", "passage"]),
  offset: z.number().min(0).max(500), width: distance, height: distance, sill: z.number().min(0).max(30),
  assembly: z.enum(["open", "glazed", "solid"]).optional(),
  recess: z.number().min(-0.6).max(0.6).optional(),
  entrySteps: z.object({ rise: z.number().min(0.12).max(1.2), run: z.number().min(0.28).max(4) }).optional(),
  visibleIn,
});
const wall = z.object({
  thickness: z.number().min(0.08).max(2),
  curveOffset: coordinate.optional(),
  glazed: z.boolean().optional(),
  openings: z.array(opening).max(16).optional(),
  finish: finish.optional(),
  visibleIn,
});

/** Metre-based construction instructions, separate from image coordinates and measured evidence. */
export const ConstructionPlan = z.object({
  title: label,
  references: z.array(z.object({
    source, role: z.enum(["geometry", "appearance", "detail"]), side: side.nullable(),
    note: z.string().trim().min(1).max(200),
  })).max(4),
  /**
   * The construction strategy, decided before any geometry: what kind of structure this is, how it is composed,
   * and its hierarchy of assemblies with the method that builds each. Elements name their assembly.
   */
  strategy: z.object({
    typology: z.string().trim().min(1).max(80),
    composition: z.enum(COMPOSITIONS),
    primary: label,
    assemblies: z.array(z.object({
      name: label, parent: label.optional(), role: z.enum(ASSEMBLY), method: z.enum(CONSTRUCTION_METHODS),
      rationale: z.string().trim().max(160).optional(),
    })).min(1).max(24),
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
    partitions: z.array(wall.extend({ a: point, b: point })).max(32).optional(),
    voids: z.array(z.array(point).min(3).max(24)).max(8).optional(),
    slabThickness: z.number().min(0.08).max(1.5),
    visibleIn,
  })).min(1).max(8),
  roof: z.object({
    kind: z.enum(["none", "flat", "shed", "gable"]), pitchDeg: z.number().min(0).max(60),
    slopeAxis: z.enum(["x", "y"]).optional(), visibleIn,
  }),
  materials: z.object({ floor: colour, walls: colour, ceiling: colour, roof: colour }),
  stairs: z.array(z.object({
    name: label, from: levelIndex, path: z.array(point).min(2).max(24), width: distance, visibleIn,
  })).max(24).optional(),
  columns: z.array(z.object({
    level: levelIndex, at: point, radius: z.number().min(0.06).max(3), visibleIn,
  })).max(80).optional(),
  pergolas: z.array(z.object({
    name: label, level: levelIndex, path: z.array(point).min(2).max(24),
    width: distance, height: z.number().min(2).max(15), visibleIn,
  })).max(12).optional(),
  forms: z.array(z.object({
    label, kind: z.enum(["sweep", "loft", "revolve"]), role: z.enum(formRoles),
    // If omitted, the datum is the top of the building. Offset adds height above that datum.
    level: levelIndex.optional(), offset: z.number().min(-20).max(400).optional(),
    curve: z.enum(formCurveKinds).optional(), points: z.array(point).min(2).max(24).optional(),
    width: distance.optional(), height: distance.optional(), endWidth: distance.optional(), endHeight: distance.optional(), repeat: distance.optional(),
    profiles: z.array(formProfile).min(2).max(6).optional(), center: point.optional(),
    profile: z.array(point).min(2).max(32).optional(), angle: z.number().min(5).max(360).optional(),
    finish: finish.optional(),
    visibleIn, ...placement,
  })).max(24).optional(),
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
  assumptions: z.array(z.string().trim().min(1).max(200)).max(12),
});
export type ConstructionPlan = z.infer<typeof ConstructionPlan>;
