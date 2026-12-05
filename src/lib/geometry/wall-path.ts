import { getWallArcData, getWallCurveFrameAt, getWallCurveStationAtPoint, normalizeWallCurveOffset } from "@pascal-app/core";
import type { Geometry } from "@/lib/vision/schemas";
import { METRES_PER } from "./units";

type Point = [number, number];
type Wall = Pick<Geometry["walls"][number], "a" | "b" | "curveOffset">;
type Units = Geometry["units"];

/** Pascal's arc frame in the wall's units. The SDK's snapping tolerance is in metres. */
export function wallPath(wall: Wall, units: Units = "m") {
  const scale = METRES_PER[units];
  const native = {
    start: wall.a.map((v) => v * scale) as Point,
    end: wall.b.map((v) => v * scale) as Point,
    curveOffset: (wall.curveOffset ?? 0) * scale,
  };
  const arc = getWallArcData(native);
  const chord = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
  const length = arc ? Math.abs(arc.delta) * arc.radius / scale : chord;
  const frame = (fraction: number) => {
    const { point, tangent, normal } = getWallCurveFrameAt(native, fraction);
    return { point: [point.x / scale, point.y / scale] as Point, tangent, normal };
  };
  return {
    length, arc,
    curveOffset: normalizeWallCurveOffset(native, native.curveOffset) / scale,
    frame,
    points: (from = 0, to = 1) => {
      const segments = arc ? Math.max(2, Math.ceil(Math.abs(arc.delta) * (to - from) / (Math.PI / 64))) : 1;
      return Array.from({ length: segments + 1 }, (_, i) => frame(from + (to - from) * i / segments).point);
    },
    project(p: Point) {
      const t = chord ? getWallCurveStationAtPoint(native, [p[0] * scale, p[1] * scale]) : 0;
      const distance = ([x, y]: Point) => Math.hypot(p[0] - x, p[1] - y);
      const middle = distance(frame(t).point);
      const start = distance(wall.a), end = distance(wall.b);
      if (start < middle && start <= end) return { offset: 0, distance: start };
      if (end < middle) return { offset: length, distance: end };
      return { offset: t * length, distance: middle };
    },
  };
}
