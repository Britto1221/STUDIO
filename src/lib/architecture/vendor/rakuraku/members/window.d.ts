export function generateWindow(params: { kind: "double-sliding" | "fixed" | "smoke"; width: number;
  height: number; sillHeight: number; frameWidth: number; frameDepth: number }): {
  solids: { outer: [number, number][]; holes?: [number, number][][]; depth: number;
    origin?: [number, number, number]; xAxis?: [number, number, number]; zAxis?: [number, number, number] }[];
  color: { r: number; g: number; b: number }; transparency?: number;
}[];
