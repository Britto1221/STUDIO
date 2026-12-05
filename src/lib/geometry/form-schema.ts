import { z } from "zod";
import { ComponentSpec, componentIssues } from "./component-schema";

const coordinate = z.number().min(-1_000_000).max(1_000_000);
const length = z.number().positive().max(1_000_000);
export const formPoint = z.tuple([coordinate, coordinate]);
export const formProfile = z.object({ elevation: coordinate, outline: z.array(formPoint).min(3).max(32), crease: z.boolean().optional() });
export const formCurveKinds = ["polyline", "arc", "bezier", "spline", "ellipse"] as const;
export const formRoles = ["canopy", "balcony", "roof", "shell", "screen", "rail",
  "dome", "tower", "arcade", "gateway", "vault", "plinth", "colonnade", "ornament", "spire", "buttress", "seating"] as const;
export const formSpine = z.discriminatedUnion("curve", [
  z.object({ curve: z.literal("polyline"), points: z.array(formPoint).min(2).max(24) }),
  z.object({ curve: z.literal("arc"), points: z.tuple([formPoint, formPoint, formPoint]) }),
  z.object({ curve: z.literal("bezier"), points: z.tuple([formPoint, formPoint, formPoint, formPoint]) }),
  z.object({ curve: z.literal("spline"), points: z.array(formPoint).min(3).max(24) }),
  z.object({ curve: z.literal("ellipse"), points: z.tuple([formPoint, formPoint, formPoint]) }),
]);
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
});
const FormUnion = z.discriminatedUnion("kind", [
  common.extend({
    kind: z.literal("sweep"), spine: formSpine,
    width: length, endWidth: length.optional(), height: length, endHeight: length.optional(),
    repeat: length.optional(),
  }),
  common.extend({ kind: z.literal("loft"), profiles: z.array(formProfile).min(2).max(6), smooth: z.boolean().optional() }),
  common.extend({
    kind: z.literal("revolve"), center: formPoint,
    profile: z.array(z.tuple([z.number().min(0).max(1_000_000), coordinate])).min(2).max(32),
    angle: z.number().min(5).max(360),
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
  if (form.kind === "component") {
    for (const message of componentIssues(form.component)) context.addIssue({ code: "custom", path: ["component"], message });
    return;
  }
  if (form.kind === "sweep" && form.spine.curve === "ellipse") {
    const [centre, major, minor] = form.spine.points;
    if (Math.hypot(major[0] - centre[0], major[1] - centre[1]) < 1e-6 || Math.hypot(minor[0] - centre[0], minor[1] - centre[1]) < 1e-6)
      context.addIssue({ code: "custom", path: ["spine", "points"], message: "An ellipse needs two nonzero radii." });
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
export type FormSpine = z.infer<typeof formSpine>;
