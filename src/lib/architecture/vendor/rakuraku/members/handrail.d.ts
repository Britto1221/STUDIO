export function generateHandrail(params: {
  length: number; railHeight: number; railDiameter: number; postPitch: number; midRails: number; toeboard: boolean;
}): { solids: { outer: [number, number][]; depth: number; origin?: [number, number, number];
  xAxis?: [number, number, number]; zAxis?: [number, number, number] }[] }[];
