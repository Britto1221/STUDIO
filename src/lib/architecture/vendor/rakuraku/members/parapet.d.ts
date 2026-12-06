import type { RakurakuMember } from "../../../rakuraku-solids";

export function generateParapet(params: {
  length: number; upstandHeight: number; wallThickness: number; copingOverhang: number;
}): RakurakuMember[];
