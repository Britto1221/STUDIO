import type { Geometry } from "@/lib/vision/schemas";
import { METRES_PER } from "./units";
import { pointInPolygon } from "./validate";

/** Exterior side of a straight wall, in its own frame. Zero means the wall has no unambiguous exterior. */
export function exteriorSide(wall: Geometry["walls"][number], model: Pick<Geometry, "walls" | "footprints" | "slabs" | "units">) {
  const metre = 1 / METRES_PER[model.units];
  const atBase = (base = 0) => Math.abs(base - (wall.base ?? 0)) < 0.05 * metre;
  const peers = model.walls.filter((other) => atBase(other.base));
  const footprints = model.footprints?.filter((item) => atBase(item.base));
  const plates = model.slabs?.filter((item) => !item.role && atBase(item.base));
  const inside = (p: [number, number]) => {
    if (footprints?.length) {
      return footprints.some((item) => !item.void && pointInPolygon(p, item.outline) && !item.holes?.some((hole) => pointInPolygon(p, hole)))
        && !footprints.some((item) => item.void && pointInPolygon(p, item.outline));
    }
    if (plates?.length) return plates.some((item) =>
      pointInPolygon(p, item.outline) && !item.holes?.some((hole) => pointInPolygon(p, hole)));
    const [px, py] = p;
    let crossings = 0;
    for (const { a, b } of peers) {
      if ((a[1] > py) !== (b[1] > py) && px < a[0] + ((py - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) crossings++;
    }
    return crossings % 2 === 1;
  };
  const dx = wall.b[0] - wall.a[0], dy = wall.b[1] - wall.a[1], length = Math.hypot(dx, dy);
  if (!length) return 0;
  const x = (wall.a[0] + wall.b[0]) / 2, y = (wall.a[1] + wall.b[1]) / 2;
  const reach = wall.thickness / 2 + 0.3 * metre;
  const right = inside([x + dy / length * reach, y - dx / length * reach]);
  const left = inside([x - dy / length * reach, y + dx / length * reach]);
  return right === left ? 0 : right ? -1 : 1;
}
