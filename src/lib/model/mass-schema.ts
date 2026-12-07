import { z } from "zod";
import { ConstructionPlan } from "../vision/construction-schema";
import { MATERIAL_NAMES, type MaterialName } from "./materials";
import type { Geometry } from "../vision/schemas";

const id = z.string().min(1).max(60);
const outline = z.array(z.tuple([z.number().finite(), z.number().finite()])).min(3).max(24);
export const MassRecipe = ConstructionPlan.shape.masses.unwrap().element.pick({
  setback: true, roof: true, rise: true, glazed: true, detached: true, bay: true,
  plateStep: true, facadeEdges: true, entryEdge: true, window: true, roofFinish: true, thickness: true,
}).extend({
  label: z.string().trim().min(1).max(60).optional(),
  outline,
  fromLevelId: id.optional(), toLevelId: id.optional(),
  material: z.enum(MATERIAL_NAMES as [MaterialName, ...MaterialName[]]).optional(),
  materialColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  topWallHeight: z.number().positive().max(1_000_000).optional(),
  slabThicknesses: z.array(z.number().positive()).max(8).optional(),
  courtyard: z.object({ outline, glazed: z.boolean().optional() }).nullable().optional().describe("An open court within this mass across its full storey range. Use null to close a previously authored court."),
});

export function massFingerprint(model: Geometry, ids: Set<string>) {
  const groups = [model.walls, model.openings, model.slabs ?? [], model.forms ?? [], model.footprints ?? [], model.elementMaterials ?? []];
  const json = JSON.stringify(groups.map((list) => list.filter((item) => ids.has("id" in item ? item.id : item.elementId))),
    (_, value: unknown) => value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value);
  let lo = 0x811c9dc5, hi = 0x9e3779b9;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    lo = Math.imul(lo ^ code, 0x01000193);
    hi = Math.imul(hi ^ code, 0x85ebca6b);
  }
  return [lo, hi].map((part) => (part >>> 0).toString(16).padStart(8, "0")).join("");
}

export const EditableMass = z.object({
  id,
  units: z.enum(["m", "mm", "ft"]),
  recipe: MassRecipe,
  memberIds: z.array(id).min(1).max(2500),
  fingerprint: z.string().regex(/^[a-f0-9]{16}$/),
});
