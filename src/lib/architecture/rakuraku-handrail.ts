import { z } from "zod";
import { canonicalRakurakuSolids } from "./rakuraku-solids";
import { generateHandrail } from "./vendor/rakuraku/members/handrail.js";

export const rakurakuHandrailParameters = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,30}$/),
  center: z.tuple([z.number().min(-100000).max(100000), z.number().min(-100000).max(100000)]),
  base: z.number().min(0).max(100000),
  rotation: z.number().min(-360).max(360),
  length: z.number().min(0.5).max(20),
  railHeight: z.number().min(0.5).max(1.5),
  railDiameter: z.number().min(0.01).max(0.1),
  postPitch: z.number().min(0.3).max(3),
  midRails: z.number().int().min(0).max(3),
  toeboard: z.boolean(),
});
export type RakurakuHandrailParameters = z.infer<typeof rakurakuHandrailParameters>;

/** Execute the pinned MIT source generator and adapt each source solid as a selectable canonical part. */
export function canonicalRakurakuHandrail(raw: RakurakuHandrailParameters) {
  const input = rakurakuHandrailParameters.parse(raw);
  const members = generateHandrail(input);
  return canonicalRakurakuSolids(members, input, "Handrail", "rakuraku-IFC/generateHandrail@7493d246",
    (_member, index) => index === 0 ? "top-rail" : index <= input.midRails ? (input.midRails === 1 ? "middle-rail-1" : `mid-rail-${index}`)
      : index === members[0].solids.length - 1 && input.toeboard ? "toeboard" : `post-${index - input.midRails}`);
}
