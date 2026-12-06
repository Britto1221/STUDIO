import { z } from "zod";
import { canonicalRakurakuSolids } from "./rakuraku-solids";
import { generateWindow } from "./vendor/rakuraku/members/window.js";

export const rakurakuWindowParameters = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]),
  base: z.number().min(0).max(100000), rotation: z.number().min(-360).max(360),
  kind: z.enum(["double-sliding", "fixed", "smoke"]),
  width: z.number().min(0.3).max(4), height: z.number().min(0.3).max(2.5),
  sillHeight: z.number().min(0).max(2), frameWidth: z.number().min(0.015).max(0.05),
  frameDepth: z.number().min(0.04).max(0.2),
});
export type RakurakuWindowParameters = z.infer<typeof rakurakuWindowParameters>;

/** Preserve the upstream frame, sash and glass solids as named Studio elements. */
export function canonicalRakurakuWindow(raw: RakurakuWindowParameters) {
  const input = rakurakuWindowParameters.parse(raw);
  if (input.width <= input.frameWidth * 2 + 0.08 || input.height <= input.frameWidth * 2 + 0.08)
    throw new Error("Window frame leaves no bounded sash opening.");
  const members = generateWindow(input);
  const result = canonicalRakurakuSolids(members, input, "Window", "rakuraku-IFC/generateWindow@7493d246",
    (member, index) => member === 1 ? `glass-${index + 1}` : index < 4
      ? ["left-jamb", "right-jamb", "head", "sill"][index] : `sash-${index - 3}`);
  const glassIds = new Set(result.forms.filter(({ label }) => label.includes("glass")).map(({ id }) => id));
  return { ...result, materials: result.materials.map((material) => glassIds.has(material.elementId)
    ? { ...material, material: "glass" } : { ...material, material: "metal" }) };
}
