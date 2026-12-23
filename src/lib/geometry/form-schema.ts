import { z } from "zod";
import { ComponentSpec, componentIssues } from "./component-schema";

const coordinate = z.number().min(-1_000_000).max(1_000_000);
const length = z.number().positive().max(1_000_000);
export const formPoint = z.tuple([coordinate, coordinate]);
export const formPoint3 = z.tuple([coordinate, coordinate, coordinate]);
export const formProfile = z.object({ elevation: coordinate, outline: z.array(formPoint).min(3).max(64), crease: z.boolean().optional() });
export const loftProfileStages = z.array(z.object({
  elevation: coordinate,
  offset: formPoint.optional(),
  rotationDeg: z.number().min(-360).max(360).optional(),
  scaleX: z.number().min(0.05).max(4).optional(),
  scaleY: z.number().min(0.05).max(4).optional(),
  crease: z.boolean().optional(),
})).min(2).max(16).describe("Ascending heights. Scale, rotate about pivot, then offset.");

/** Expand compact construction input into the same editable profiles used by every loft. */
export function resolveLoftProfiles(input: {
  profiles?: z.infer<typeof formProfile>[] | null;
  outline?: z.infer<typeof formPoint>[] | null;
  profileStages?: z.infer<typeof loftProfileStages> | null;
  profilePivot?: z.infer<typeof formPoint> | null;
}) {
  if (input.profiles) {
    if (input.profileStages) return { error: "Use explicit profiles or outline and profileStages, not both." } as const;
    return { profiles: input.profiles } as const;
  }
  const { outline, profileStages } = input;
  if (!outline || !profileStages) return { error: "Supply loft profiles, or an outline and profileStages." } as const;
  const [px, py] = input.profilePivot ?? [
    outline.reduce((sum, point) => sum + point[0], 0) / outline.length,
    outline.reduce((sum, point) => sum + point[1], 0) / outline.length,
  ];
  return { profiles: profileStages.map(({ elevation, offset = [0, 0], rotationDeg = 0, scaleX = 1, scaleY = 1, crease }) => {
    const radians = rotationDeg * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    return {
      elevation, crease,
      outline: outline.map(([x, y]): [number, number] => {
        const dx = (x - px) * scaleX, dy = (y - py) * scaleY;
        return [px + offset[0] + dx * cos - dy * sin, py + offset[1] + dx * sin + dy * cos];
      }),
    };
  }) } as const;
}
export const formCurveKinds = ["polyline", "arc", "bezier", "spline", "ellipse"] as const;
export const formRoles = [
  "canopy", "balcony", "roof", "shell", "screen", "rail",
  "dome", "tower", "arcade", "gateway", "vault", "plinth", "colonnade", "ornament", "spire", "buttress", "seating",
  "truss", "bridge", "atrium", "core", "landscape", "fixture", "custom",
] as const;

/** Compiled mass roofs retain their vault or shell role for modelling and inspection. */
export function isRoofCover(form: Pick<Form, "id" | "kind" | "role">) {
  return form.role === "roof" || (form.kind === "loft" && (form.role === "vault" || form.role === "shell") && form.id.endsWith("-roof-form"));
}

export function isRoofReplacement(form: Form) {
  return form.role === "roof" && !(form.kind === "extrude" && form.roofJunction);
}
export const formSpine = z.discriminatedUnion("curve", [
  z.object({ curve: z.literal("polyline"), points: z.array(formPoint).min(2).max(24) }),
  z.object({ curve: z.literal("arc"), points: z.tuple([formPoint, formPoint, formPoint]) }),
  z.object({ curve: z.literal("bezier"), points: z.tuple([formPoint, formPoint, formPoint, formPoint]) }),
  z.object({ curve: z.literal("spline"), points: z.array(formPoint).min(3).max(24) }),
  z.object({ curve: z.literal("ellipse"), points: z.tuple([formPoint, formPoint, formPoint]) }),
]);
export const formClipPlane = z.object({
  normal: formPoint3,
  offset: coordinate,
});
export const formInstance = z.object({
  id: z.string().min(1).max(60),
  at: formPoint3,
  rotation: z.number().min(-360).max(360).optional(),
  scale: z.number().positive().max(20).optional(),
});
const common = z.object({
  id: z.string().min(1).max(60),
  label: z.string().trim().min(1).max(80),
  role: z.enum(formRoles),
  base: coordinate,
  levelId: z.string().min(1).max(60).optional(),
  provenance: z.enum(["confirmed", "observed", "derived", "inferred", "proposed", "assumed"]),
  /** The architectural assembly this element belongs to (an id in `Geometry.assemblies`). */
  assemblyId: z.string().min(1).max(60).optional(),
  /** The form this one stands on. Its base follows that form's top when the support changes. */
  restsOn: z.string().min(1).max(60).optional(),
  /** Controlled planar half-space clipping in [planX, planY, elevation] relative to form base. */
  clip: z.array(formClipPlane).max(6).optional(),
  /** Optional GPU-instanced copies of this form with stable per-instance ids. */
  instances: z.array(formInstance).max(1000).optional(),
});
const FormUnion = z.discriminatedUnion("kind", [
  common.extend({
    kind: z.literal("sweep"), spine: formSpine,
    width: length, endWidth: length.optional(), height: length, endHeight: length.optional(),
    repeat: length.optional(),
    /** Optional normalized 2D cross-section [across (-0.5..0.5), up (0..1)] scaled by width/height. */
    section: z.array(formPoint).min(3).max(24).optional(),
    /** Optional per-control-point vertical offset in model units for 3D swept spines. */
    elevations: z.array(coordinate).min(2).max(24).optional(),
    /** Optional progressive twist in degrees along the spine. */
    twist: z.number().min(-720).max(720).optional(),
  }),
  common.extend({
    kind: z.literal("loft"), profiles: z.array(formProfile).min(2).max(16), smooth: z.boolean().optional(),
    /** Optional shell wall thickness (inward offset with inner/outer faces and rim closure). */
    thickness: length.optional(),
    openEnds: z.boolean().optional(),
  }),
  common.extend({
    kind: z.literal("revolve"), center: formPoint,
    profile: z.array(z.tuple([z.number().min(0).max(1_000_000), coordinate])).min(2).max(32),
    angle: z.number().min(5).max(360),
    /** Start angle in degrees so partial revolutions rotate cleanly in assembly programs. */
    startAngle: z.number().min(-360).max(360).optional(),
    thickness: length.optional(),
  }),
  common.extend({
    kind: z.literal("extrude"),
    outline: z.array(formPoint).min(3).max(64),
    roofJunction: z.object({ roofId: common.shape.id, adjoiningId: common.shape.id }).optional(),
    holes: z.array(z.array(formPoint).min(3).max(64)).max(16).optional(),
    height: length,
    taper: z.number().min(0.05).max(4).optional(),
    twist: z.number().min(-720).max(720).optional(),
    thickness: length.optional(),
    bevel: z.number().min(0).max(2).optional(),
    steps: z.number().int().min(1).max(48).optional(),
  }),
  common.extend({
    kind: z.literal("mesh"),
    /** Vertices in [planX, planY, elevationAboveBase]. Custom mesh geometry retains source provenance but not semantic wall/opening editability. */
    vertices: z.array(formPoint3).min(3).max(2400),
    indices: z.array(z.number().int().min(0).max(2399)).min(3).max(7200),
    normals: z.array(formPoint3).min(3).max(2400).optional(),
    uvs: z.array(formPoint).min(3).max(2400).optional(),
    doubleSided: z.boolean().optional(),
    sourceProgram: z.string().max(120).optional(),
  }),
  common.extend({
    kind: z.literal("component"), center: formPoint, rotation: z.number().min(-360).max(360),
    component: ComponentSpec,
  }),
]);
const area = (points: [number, number][]) => points.reduce((sum, [x, y], i) => {
  const [nx, ny] = points[(i + 1) % points.length];
  return sum + x * ny - nx * y;
}, 0) / 2;

export const Form = FormUnion.superRefine((form, context) => {
  if (form.instances) {
    const seen = new Set<string>();
    for (const [index, instance] of form.instances.entries()) {
      if (seen.has(instance.id)) {
        context.addIssue({ code: "custom", path: ["instances", index, "id"], message: `Duplicate instance id "${instance.id}".` });
      }
      seen.add(instance.id);
    }
  }
  if (form.kind === "component") {
    for (const message of componentIssues(form.component)) context.addIssue({ code: "custom", path: ["component"], message });
    return;
  }
  if (form.kind === "sweep") {
    if (form.spine.curve === "ellipse") {
      const [centre, major, minor] = form.spine.points;
      if (Math.hypot(major[0] - centre[0], major[1] - centre[1]) < 1e-6 || Math.hypot(minor[0] - centre[0], minor[1] - centre[1]) < 1e-6)
        context.addIssue({ code: "custom", path: ["spine", "points"], message: "An ellipse needs two nonzero radii." });
    }
    if (form.elevations && form.elevations.length !== form.spine.points.length) {
      context.addIssue({ code: "custom", path: ["elevations"], message: "Sweep elevations must match the number of spine control points." });
    }
    return;
  }
  if (form.kind === "extrude") {
    if (Math.abs(area(form.outline)) < 1e-8) {
      context.addIssue({ code: "custom", path: ["outline"], message: "An extruded outline needs a nonzero area." });
    }
    if (form.holes) {
      for (const [index, hole] of form.holes.entries()) {
        if (Math.abs(area(hole)) < 1e-8) {
          context.addIssue({ code: "custom", path: ["holes", index], message: "An extrusion hole needs a nonzero area." });
        }
      }
    }
    return;
  }
  if (form.kind === "mesh") {
    if (form.normals && form.normals.length !== form.vertices.length) {
      context.addIssue({ code: "custom", path: ["normals"], message: "Mesh normals must match the vertex count." });
    }
    if (form.uvs && form.uvs.length !== form.vertices.length) {
      context.addIssue({ code: "custom", path: ["uvs"], message: "Mesh UVs must match the vertex count." });
    }
    if (form.indices.length % 3 !== 0) {
      context.addIssue({ code: "custom", path: ["indices"], message: "Custom mesh indices must form complete triangles (multiple of 3)." });
    }
    for (const [i, idx] of form.indices.entries()) {
      if (idx >= form.vertices.length) {
        context.addIssue({ code: "custom", path: ["indices", i], message: `Mesh index ${idx} exceeds vertex count ${form.vertices.length}.` });
        break;
      }
    }
    return;
  }
  if (form.kind !== "loft") return;
  const count = form.profiles[0].outline.length;
  const firstArea = area(form.profiles[0].outline);
  for (const [index, profile] of form.profiles.entries()) {
    if (profile.outline.length !== count)
      context.addIssue({ code: "custom", path: ["profiles", index, "outline"], message: "Loft profiles need the same number of corresponding vertices." });
    if (Math.abs(area(profile.outline)) < 1e-8)
      context.addIssue({ code: "custom", path: ["profiles", index, "outline"], message: "A loft profile needs a nonzero area." });
    else if (Math.sign(area(profile.outline)) !== Math.sign(firstArea))
      context.addIssue({ code: "custom", path: ["profiles", index, "outline"], message: "Loft profile vertices must follow the same winding direction." });
    if (index > 0 && profile.elevation <= form.profiles[index - 1].elevation)
      context.addIssue({ code: "custom", path: ["profiles", index, "elevation"], message: "Loft profiles must be ordered from lowest to highest elevation." });
  }
});
export type Form = z.infer<typeof Form>;

export function isFurnitureForm(form: Form): form is Extract<Form, { kind: "component" }> & {
  component: Extract<ComponentSpec, { type: "furniture" }>;
} {
  return form.kind === "component" && form.component.type === "furniture";
}
export type FormSpine = z.infer<typeof formSpine>;
export type FormInstance = z.infer<typeof formInstance>;
