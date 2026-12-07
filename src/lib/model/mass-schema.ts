import { z } from "zod";
import { ConstructionPlan } from "../vision/construction-schema";
import { MATERIAL_NAMES, type MaterialName } from "./materials";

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
  courtyard: z.object({ outline, glazed: z.boolean().optional() }).nullable().optional().describe("An open court within this mass across its full storey range. Use null to close a previously authored court."),
});

export const EditableMass = z.object({
  id,
  units: z.enum(["m", "mm", "ft"]),
  recipe: MassRecipe,
  memberIds: z.array(id).min(1).max(2500),
  fingerprint: z.string().regex(/^[a-f0-9]{16}$/),
});
