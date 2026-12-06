import { z } from "zod";
import { canonicalRakurakuSolids } from "./rakuraku-solids";
import { generateFoldedroof } from "./vendor/rakuraku/members/foldedroof.js";

export const rakurakuRoofParameters = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]),
  base: z.number().min(0).max(100000), rotation: z.number().min(-360).max(360),
  ridgeHeight: z.number().min(0.04).max(0.3),
  pitch: z.number().min(0.1).max(0.6),
  crestWidth: z.number().min(0.01).max(0.2),
  valleyWidth: z.number().min(0.01).max(0.2),
  thickness: z.number().min(0.0004).max(0.0016),
  length: z.number().min(0.5).max(15),
  ribs: z.number().int().min(1).max(3),
  slope: z.number().min(0).max(5),
});

export function canonicalRakurakuRoof(raw: z.infer<typeof rakurakuRoofParameters>) {
  const input = rakurakuRoofParameters.parse(raw);
  if (input.crestWidth + input.valleyWidth >= input.pitch) {
    throw new Error("Crest and valley widths must leave room for sloping sides.");
  }
  const width = input.ribs * input.pitch + input.valleyWidth;
  const result = canonicalRakurakuSolids(generateFoldedroof({ ...input, width }), input,
    "Folded roof", "rakuraku-IFC/generateFoldedroof@7493d246", () => "panel");
  return { ...result, forms: result.forms.map((form) => ({ ...form, role: "roof" as const })),
    materials: result.materials.map((material) => ({ ...material, material: "metal" })) };
}
