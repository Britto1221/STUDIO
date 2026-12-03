import type { Geometry } from "@/lib/vision/schemas";
import { METRES_PER } from "./units";

export type WallSide = "n" | "e" | "s" | "w";
export type RoomOpening = { wall: WallSide; width: number; height: number; offset?: number; sill?: number };
export type RoomInput = {
  length: number; // along x (south/north walls)
  width: number; // along y (east/west walls)
  height: number;
  units: Geometry["units"];
  wallThickness?: number;
  doors?: RoomOpening[];
  windows?: RoomOpening[];
};

export const DEFAULT_MATERIALS: Geometry["materials"] = {
  floor: "#b9a68a",
  walls: "#ece8df",
  ceiling: "#f7f6f0",
  roof: "#6b6358",
};

/**
 * Rectangular room: floor (0,0)-(length,width), walls on the floor edges (centre lines),
 * counter-clockwise s -> e -> n -> w. Openings without an offset are centred on their wall.
 */
export function roomFromDimensions(input: RoomInput): Geometry {
  const { length: L, width: W, height: H, units } = input;
  const t = input.wallThickness ?? 0.2 / METRES_PER[units];
  const ends: Record<WallSide, [[number, number], [number, number]]> = {
    s: [[0, 0], [L, 0]],
    e: [[L, 0], [L, W]],
    n: [[L, W], [0, W]],
    w: [[0, W], [0, 0]],
  };
  const wallLen = (s: WallSide) => (s === "n" || s === "s" ? L : W);
  const counters: Record<string, number> = {};
  const opening = (kind: "door" | "window") => (o: RoomOpening) => {
    counters[kind] = (counters[kind] ?? 0) + 1;
    return {
      id: `${kind === "door" ? "d" : "win"}${counters[kind]}`,
      wallId: o.wall,
      kind,
      offset: o.offset ?? Math.max(0, (wallLen(o.wall) - o.width) / 2),
      width: o.width,
      height: o.height,
      sill: kind === "door" ? 0 : (o.sill ?? 0.9 / METRES_PER[units]),
    };
  };
  return {
    units,
    floor: [[0, 0], [L, 0], [L, W], [0, W]],
    walls: (["s", "e", "n", "w"] as const).map((id) => ({ id, a: ends[id][0], b: ends[id][1], thickness: t, height: H })),
    openings: [...(input.doors ?? []).map(opening("door")), ...(input.windows ?? []).map(opening("window"))],
    furniture: [],
    ceiling: true,
    roof: { kind: "none", pitchDeg: 30 },
    materials: DEFAULT_MATERIALS,
  };
}
