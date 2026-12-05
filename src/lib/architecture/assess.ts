import { formTop } from "../geometry/form-stack";
import { wallPath } from "../geometry/wall-path";
import type { Geometry } from "../vision/schemas";
import { concept, conceptsForForm } from "./knowledge";

/**
 * Design checks on a completed model. Geometric validity is checked elsewhere; these ask whether the design
 * holds together: are the developed sides as considered as the drawn front, does every element stand on
 * something, does anything contradict the chosen design language, are the openings of one family, is it
 * roofed. Each finding names its elements and says why. There is no score: the checks inform, they do not grade.
 */
export type DesignFinding = {
  kind: "blank-side" | "floating" | "foreign" | "proportion" | "roof";
  level: "issue" | "note"; message: string; elementIds: string[];
};
export type DesignAssessment = { findings: DesignFinding[]; provenance: { drawn: number; confirmed: number; inferred: number; proposed: number } };

type Point = [number, number];
type Wall = Geometry["walls"][number];
type Side = "front" | "rear" | "left" | "right";

function cross(p: Point, r: Point, a: Point, b: Point) {
  const s: Point = [b[0] - a[0], b[1] - a[1]];
  const d = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(d) < 1e-9) return false;
  const t = ((a[0] - p[0]) * s[1] - (a[1] - p[1]) * s[0]) / d;
  const u = ((a[0] - p[0]) * r[1] - (a[1] - p[1]) * r[0]) / d;
  return t > 0 && u >= 0 && u <= 1;
}

/**
 * The side a wall shows on, or null for an inner wall: looking out from its face along its normal, no other wall
 * of the storey is in the way. Plan frame: the front faces -Y.
 */
function exteriorSides(walls: Wall[]): Map<string, Side> {
  const out = new Map<string, Side>();
  const chords = walls.map((wall) => wallPath(wall).points());
  for (const [i, wall] of walls.entries()) {
    const path = wallPath(wall);
    const { point, tangent } = path.frame(0.5);
    for (const sign of [1, -1]) {
      const normal: Point = [sign * tangent.y, -sign * tangent.x];
      const start: Point = [point[0] + normal[0] * (wall.thickness / 2 + 0.05), point[1] + normal[1] * (wall.thickness / 2 + 0.05)];
      const blocked = chords.some((pts, j) => j !== i && pts.some((p, k) => k > 0 && cross(start, normal, pts[k - 1], p)));
      if (blocked) continue;
      out.set(wall.id, Math.abs(normal[0]) > Math.abs(normal[1]) ? (normal[0] > 0 ? "right" : "left") : (normal[1] > 0 ? "rear" : "front"));
      break;
    }
  }
  return out;
}

export function assessDesign(model: Geometry): DesignAssessment {
  const findings: DesignFinding[] = [];
  const levels = model.levels?.length ? model.levels : [{ id: undefined, name: "the building", base: 0, height: Math.max(...model.walls.map((wall) => wall.height), 3) }];

  // Developed sides: a side with no openings behind a front that has a rhythm of them.
  for (const level of levels) {
    const walls = model.walls.filter((wall) => wall.levelId === level.id && !wall.glazed);
    const sides = exteriorSides(model.walls.filter((wall) => wall.levelId === level.id));
    const bySide = (side: Side) => walls.filter((wall) => sides.get(wall.id) === side);
    const openingsOn = (list: Wall[]) => model.openings.filter((opening) => list.some((wall) => wall.id === opening.wallId));
    const front = openingsOn(bySide("front")).length;
    if (front < 2) continue;
    for (const side of ["left", "right", "rear"] as const) {
      const list = bySide(side);
      const length = list.reduce((sum, wall) => sum + wallPath(wall).length, 0);
      if (length < 3 || openingsOn(list).length || model.design?.sides?.[side] === "plain") continue;
      findings.push({ kind: "blank-side", level: "issue", elementIds: list.map(({ id }) => id),
        message: `The ${side} side of ${level.name} has no openings while its front has ${front}. Develop it from the front's rhythm, or keep it blank if that is the design.` });
    }
  }

  // Support: every component stands on the site, on a storey's walls (a cornice, a portal), or on another form.
  const forms = model.forms ?? [];
  const datums = [0, ...levels.map((level) => level.base + level.height), ...forms.map(formTop)];
  const onWalls = (base: number) => base <= 0.05 || levels.some((level) => base >= level.base - 0.05 && base <= level.base + level.height + 0.05);
  for (const form of forms) {
    if (form.kind !== "component" || onWalls(form.base) || (form.restsOn && forms.some(({ id }) => id === form.restsOn))) continue;
    const gap = Math.min(...datums.map((datum) => form.base - datum).filter((value) => value >= -0.05));
    if (gap > 0.1) findings.push({ kind: "floating", level: "issue", elementIds: [form.id],
      message: `${form.label} starts ${gap.toFixed(2)} m above the nearest support. Seat it on the element below it.` });
  }

  // Design language: elements the chosen styles' profiles list as foreign to them.
  for (const styleId of model.design?.styles ?? []) {
    const style = concept(styleId);
    const avoid = new Set(style?.profile?.avoid ?? []);
    for (const form of forms) {
      const foreign = conceptsForForm(form).find(({ id }) => avoid.has(id));
      if (foreign) findings.push({ kind: "foreign", level: "note", elementIds: [form.id],
        message: `${form.label} is ${/^[aeiou]/i.test(foreign.term) ? "an" : "a"} ${foreign.term.toLowerCase()}, which is foreign to ${style!.term} in Studio's library. Keep it only if the contrast is intended.` });
    }
  }

  // Openings of one family: a window far from its storey's typical proportion.
  for (const level of levels) {
    const windows = model.openings.filter((opening) => opening.kind === "window" && opening.levelId === level.id);
    if (windows.length < 3) continue;
    const ratios = windows.map(({ height, width }) => height / width).sort((p, q) => p - q);
    const typical = ratios[Math.floor(ratios.length / 2)];
    const odd = windows.filter(({ height, width }) => Math.max(height / width / typical, typical / (height / width)) > 1.8);
    if (odd.length && odd.length <= windows.length / 3) findings.push({ kind: "proportion", level: "note", elementIds: odd.map(({ id }) => id),
      message: `${odd.length} window${odd.length === 1 ? "" : "s"} on ${level.name} ${odd.length === 1 ? "differs" : "differ"} strongly from the storey's typical proportion (height ${typical.toFixed(1)} × width).` });
  }

  if (model.roof.kind === "none" && !forms.some(({ role }) => ["roof", "shell", "dome", "vault"].includes(role))) {
    findings.push({ kind: "roof", level: "note", elementIds: [], message: "The model has no roof: add one, or confirm that the top storey is an open terrace." });
  }

  const provenance = { drawn: 0, confirmed: 0, inferred: 0, proposed: 0 };
  for (const item of [...model.walls, ...model.openings, ...forms, ...(model.slabs ?? [])]) {
    const value = item.provenance;
    if (value === "observed") provenance.drawn += 1;
    else if (value === "confirmed") provenance.confirmed += 1;
    else if (value === "proposed") provenance.proposed += 1;
    else provenance.inferred += 1;
  }
  return { findings, provenance };
}
