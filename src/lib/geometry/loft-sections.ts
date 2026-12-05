import type { Form } from "./form-schema";

type Profile = Extract<Form, { kind: "loft" }>["profiles"][number];
type Point = Profile["outline"][number];

const TOLERANCE = 0.004;
const MAX_DEPTH = 6;

/** Sample a bounded, shape-preserving cubic through corresponding profile vertices. */
export function loftSections(profiles: Profile[]) {
  const rows = [profiles[0]];
  const creases = new Set<number>();
  for (let i = 0; i + 1 < profiles.length; i++) {
    const a = profiles[i], b = profiles[i + 1];
    const height = b.elevation - a.elevation;
    const section = (j: number, axis: 0 | 1) => {
      const slope = (k: number) => (profiles[k + 1].outline[j][axis] - profiles[k].outline[j][axis])
        / (profiles[k + 1].elevation - profiles[k].elevation);
      const adjacentTangent = (k: number) => {
        const current = slope(i);
        if (k < 0 || k >= profiles.length - 1) return current;
        const adjacent = slope(k);
        return current * adjacent <= 0 ? 0 : 2 * current * adjacent / (current + adjacent);
      };
      const from = a.outline[j][axis], to = b.outline[j][axis];
      const m0 = height * adjacentTangent(a.crease ? -1 : i - 1);
      const m1 = height * adjacentTangent(b.crease ? -1 : i + 1);
      return (t: number) => {
        const u = 1 - t;
        return from + t * t * (3 - 2 * t) * (to - from) + t * u * (u * m0 - t * m1);
      };
    };
    const coordinates = a.outline.map((_, j) => [section(j, 0), section(j, 1)] as const);
    const at = (t: number): Profile => ({
      elevation: a.elevation + t * height,
      outline: coordinates.map(([x, y]): Point => [x(t), y(t)]),
    });
    const subdivide = (lo: number, hi: number, start: Profile, end: Profile, depth: number) => {
      const middle = at((lo + hi) / 2);
      const exceedsTolerance = (profile: Profile, t: number) => profile.outline.some(([x, y], j) => {
        const [ax, ay] = start.outline[j], [bx, by] = end.outline[j];
        return Math.hypot(x - ax - (bx - ax) * t, y - ay - (by - ay) * t) > TOLERANCE;
      });
      // Quarter samples catch the inflection of a cubic whose midpoint is on the chord.
      if (depth < MAX_DEPTH && (exceedsTolerance(middle, 0.5)
        || exceedsTolerance(at((3 * lo + hi) / 4), 0.25) || exceedsTolerance(at((lo + 3 * hi) / 4), 0.75))) {
        subdivide(lo, (lo + hi) / 2, start, middle, depth + 1);
        subdivide((lo + hi) / 2, hi, middle, end, depth + 1);
      } else rows.push(end);
    };
    subdivide(0, 1, a, b, 0);
    if (b.crease && i + 2 < profiles.length) creases.add(rows.length - 1);
  }
  return { rows, creases };
}
