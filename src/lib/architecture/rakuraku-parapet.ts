import { z } from "zod";
import { canonicalRakurakuSolids } from "./rakuraku-solids";
import { generateParapet } from "./vendor/rakuraku/members/parapet.js";

export const rakurakuParapetParameters = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]),
  base: z.number().min(0).max(100000), rotation: z.number().min(-360).max(360),
  length: z.number().min(0.5).max(30),
  upstandHeight: z.number().min(0.3).max(1.5),
  wallThickness: z.number().min(0.1).max(0.3),
  copingOverhang: z.number().min(0).max(0.15),
});

export function canonicalRakurakuParapet(raw: z.infer<typeof rakurakuParapetParameters>) {
  const input = rakurakuParapetParameters.parse(raw);
  const result = canonicalRakurakuSolids(generateParapet(input), input, "Parapet",
    "rakuraku-IFC/generateParapet@7493d246", (member) => member === 0 ? "upstand" : "coping");
  const coping = new Set(result.forms.filter((form) => form.assemblyId === `${input.id}-coping`).map(({ id }) => id));
  return { ...result, materials: result.materials.map((entry) => ({ ...entry, material: coping.has(entry.elementId) ? "metal" : "concrete" })) };
}
