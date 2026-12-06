import type { RakurakuMember } from "../../../rakuraku-solids";

export function generateFoldedroof(params: {
  ridgeHeight: number; pitch: number; crestWidth: number; valleyWidth: number;
  thickness: number; length: number; width: number; slope: number;
}): RakurakuMember[];
