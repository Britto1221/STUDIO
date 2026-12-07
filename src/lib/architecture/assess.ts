import { facadeFor } from "../geometry/facade-schema";
import { formTop } from "../geometry/form-stack";
import { isRoofReplacement } from "../geometry/form-schema";
import { convertGeometry } from "../geometry/units";
import { exteriorSide } from "../geometry/exterior-side";
import { wallPath } from "../geometry/wall-path";
import type { ModelOperation } from "../model/operations";
import type { Geometry } from "../vision/schemas";
import { concept, conceptsForForm } from "./knowledge";

/**
 * Design checks on a completed model. Geometric validity is checked elsewhere; these ask whether the design
 * holds together: are the developed sides as considered as the drawn front, does every element stand on
 * something, does anything contradict the chosen design language, are the openings of one family, is it
 * roofed. Each finding names its elements and says why. There is no score: the checks inform, they do not grade.
 */
export type DesignFinding = {
  kind: "blank-side" | "floating" | "foreign" | "proportion" | "roof" | "facade" | "composition" | "occluded-opening";
  level: "issue" | "note"; message: string; elementIds: string[];
  /** A bounded, validated change that answers the finding; never offered against a confirmed façade. */
  fix?: Extract<ModelOperation, { kind: "set_facade" }>[];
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
 * Spatial checks on the composed masses (Geometry.footprints): does an axial composition stay symmetric about its
 * axis, do wings stay subordinate to the primary volume, are courts wide enough for daylight, and how far does a
 * cantilever reach beyond what carries it. Notes inform; an issue marks a reach that needs a decision.
 */
export function critiqueComposition(model: Geometry): DesignFinding[] {
  const findings: DesignFinding[] = [];
  const footprints = model.footprints ?? [];
  if (!footprints.some((item) => item.id.startsWith("mass-"))) return findings;
  const groups = new Map<string, NonNullable<Geometry["footprints"]>>();
  for (const item of footprints) {
    if (!item.id.startsWith("mass-")) continue;
    const key = item.id.replace(/-\d+$/, "");
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const primary = footprints.filter((item) => item.id.startsWith("level-"));
  const ground = primary[0];
  if (!ground) return findings;
  const box = (ring: Point[]) => {
    const xs = ring.map(([x]) => x), ys = ring.map(([, y]) => y);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const area = (ring: Point[]) => Math.abs(ring.reduce((sum, [x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; return sum + x * ny - nx * y; }, 0) / 2);
  const axis = (box(ground.outline).x0 + box(ground.outline).x1) / 2;
  const primaryTop = Math.max(...primary.map((item) => item.base + item.height));
  const name = (key: string) => key.replace(/^mass-\d+-/, "").replace(/-/g, " ");
  const axial = model.design?.composition === "axial-symmetric" || model.design?.composition === "bilateral";
  const solids = [...groups.entries()].filter(([, items]) => !items[0].void);

  for (const [key, items] of solids) {
    const lowest = items.reduce((p, q) => (q.base < p.base ? q : p));
    const b = box(lowest.outline);
    const top = Math.max(...items.map((item) => item.base + item.height));
    if (axial) {
      const centred = Math.abs((b.x0 + b.x1) / 2 - axis) < 0.6;
      const twin = solids.some(([other, list]) => other !== key && list.some((item) => {
        const o = box(item.outline);
        return Math.abs(o.x0 - (2 * axis - b.x1)) < 1 && Math.abs(o.x1 - (2 * axis - b.x0)) < 1 && Math.abs(o.y0 - b.y0) < 1 && Math.abs(o.y1 - b.y1) < 1;
      }));
      if (!centred && !twin) findings.push({ kind: "composition", level: "note", elementIds: items.map(({ id }) => id),
        message: `The ${name(key)} sits off the composition's axis without a twin: mirror it about the axis or centre it, or choose an asymmetric composition.` });
      if (top >= primaryTop - 0.05 && area(lowest.outline) >= area(ground.outline) * 0.5) findings.push({ kind: "composition", level: "note", elementIds: items.map(({ id }) => id),
        message: `The ${name(key)} rises to the primary volume's full height with half its footprint or more, so the two compete. Lower it a storey to keep the hierarchy.` });
    }
    // Check each plate. A mass starting on grade can still overhang where it steps or rotates above.
    let reach = 0;
    for (const plate of items.filter(({ base }) => base > 0.05)) {
      const below = footprints.filter((item) => !item.void && Math.abs(item.base + item.height - plate.base) < 0.05);
      if (!below.length) continue;
      reach = Math.max(reach, ...plate.outline.map((p) => {
        if (below.some((item) => inside(p, item.outline))) return 0;
        return Math.min(...below.flatMap((item) => item.outline.map((a, i) => toSegment(p, a, item.outline[(i + 1) % item.outline.length]))));
      }));
    }
    if (reach > 10) findings.push({ kind: "composition", level: "issue", elementIds: items.map(({ id }) => id),
      message: `The ${name(key)} cantilevers ${reach.toFixed(1)} m. Beyond about 10 m it needs a storey-deep truss or a support below: decide which, and express it.` });
    else if (reach > 1.5) findings.push({ kind: "composition", level: "note", elementIds: items.map(({ id }) => id),
      message: `The ${name(key)} cantilevers ${reach.toFixed(1)} m: a deep edge beam or an expressed transfer structure would show how it is carried.` });
  }
  for (const [key, items] of groups) {
    if (!items[0].void) continue;
    const b = box(items[0].outline);
    const width = Math.min(b.x1 - b.x0, b.y1 - b.y0);
    const height = Math.max(...items.map((item) => item.base + item.height)) - Math.min(...items.map((item) => item.base));
    if (width < height * 0.5) findings.push({ kind: "composition", level: "note", elementIds: items.map(({ id }) => id),
      message: `The ${name(key)} is ${width.toFixed(1)} m across between walls ${height.toFixed(1)} m high: a light well rather than a court. Widen it if it is meant to be lived in.` });
  }
  return findings;
}

function inside([px, py]: Point, ring: Point[]) {
  let crossings = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    if ((a[1] > py) !== (b[1] > py) && px < a[0] + ((py - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) crossings++;
  }
  return crossings % 2 === 1;
}

function toSegment(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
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

type SetFacade = Extract<ModelOperation, { kind: "set_facade" }>;
const set = (facadeField: SetFacade["facadeField"], value: string | number | boolean): SetFacade =>
  typeof value === "string" ? { kind: "set_facade", facadeField, option: value }
    : typeof value === "number" ? { kind: "set_facade", facadeField, value } : { kind: "set_facade", facadeField, flag: value };

/**
 * The façade critic: whether the exterior walls are articulated as a built façade rather than flat planes with
 * holes. Checks depth layers, a base, a top, entrance emphasis, relief of long repetitive walls, and arch heads
 * the chosen language does not use. Each finding carries at most three set_facade operations; a confirmed façade
 * gets the finding without a fix, because only the student may change it.
 */
export function critiqueFacade(model: Geometry, levels: { id?: string; base: number; height: number }[]): DesignFinding[] {
  const styles = model.design?.styles ?? [];
  const exterior = levels.flatMap((level) => {
    const sides = exteriorSides(model.walls.filter((wall) => wall.levelId === level.id));
    return model.walls.filter((wall) => sides.has(wall.id) && !wall.curveOffset).map((wall) => ({ wall, side: sides.get(wall.id)! }));
  });
  const solid = exterior.filter(({ wall }) => !wall.glazed);
  if (!solid.length) return [];
  const confirmed = model.facade?.provenance === "confirmed";
  const { provenance: _p, ...explicit } = model.facade ?? {};
  void _p;
  const active = styles.length > 0 || Boolean(model.facade);
  const facade = facadeFor(styles, explicit);
  const ids = solid.map(({ wall }) => wall.id);
  const out: DesignFinding[] = [];
  const add = (message: string, elementIds: string[], fix: SetFacade[], level: DesignFinding["level"] = "issue") =>
    out.push({ kind: "facade", level, message, elementIds, ...(confirmed || !fix.length ? {} : { fix: fix.slice(0, 3) }) });

  if (!active) {
    add("The exterior walls are flat planes with openings cut through them: no reveals, sills, base or cornice. Apply a façade treatment.", ids,
      [set("reveal", 0.2), set("sill", "slab"), set("cornice", "band")]);
    return out;
  }
  const layers = [facade.reveal >= 0.12, facade.surround !== "none", facade.sill !== "none", facade.pilasters !== "none" || facade.fins > 0 || facade.niches !== "none"]
    .filter(Boolean).length;
  // Flush planes are the point of these languages; framing their openings would be a correction against the design.
  const flush = styles.some((id) => ["modernism", "minimalism", "bauhaus", "international-style", "high-tech"].includes(id));
  if (layers < 2 && !flush) add(`The façade reads in ${layers === 0 ? "one plane" : "two planes"}: openings sit near the wall face with nothing around them. Deepen the reveals and frame the openings.`, ids,
    [...(facade.reveal < 0.12 ? [set("reveal", 0.22)] : []), ...(facade.surround === "none" ? [set("surround", "band")] : []), ...(facade.sill === "none" ? [set("sill", "slab")] : [])]);

  const storeys = new Set(solid.map(({ wall }) => wall.levelId)).size;
  const tall = Math.max(...solid.map(({ wall }) => wall.height));
  if (facade.plinth === 0 && !facade.rustication && (storeys > 1 || tall > 6)) add("The walls meet the ground without a base course, so the building looks set down rather than founded.",
    ids, [set("plinth", 0.6)]);

  const flatRoof = model.roof.kind === "none" || model.roof.kind === "flat";
  if (facade.cornice === "none" && flatRoof && !(model.forms ?? []).some((form) => form.kind === "component" && form.component.type === "moulding"))
    add("The walls stop without a cornice, parapet or coping, so the top of the building is undefined.", ids, [set("cornice", storeys > 2 ? "parapet" : "band")]);

  const doors = model.openings.filter((opening) => opening.kind === "door" && solid.some(({ wall, side }) => wall.id === opening.wallId && side === "front"));
  if (doors.length && facade.doorSurround === "none" && facade.surround === "none") add("The entrance is cut like any other opening; nothing marks it as the way in.",
    doors.map(({ id }) => id), [set("doorSurround", "frame")]);

  for (const { wall } of solid) {
    const windows = model.openings.filter((opening) => opening.wallId === wall.id && opening.kind === "window");
    const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    if (length < 18 || windows.length < 6) continue;
    const widths = windows.map(({ width }) => width);
    if (Math.max(...widths) - Math.min(...widths) > 0.2) continue;
    if (facade.pilasters === "none" && facade.fins === 0 && facade.joints === 0) {
      add(`Wall ${wall.id} repeats ${windows.length} identical windows along ${length.toFixed(0)} m with no vertical division. Group them into bays.`, [wall.id], [set("pilasters", "bays")]);
      break;
    }
  }

  if (explicit.head) {
    const native = facadeFor(styles).head;
    if (native !== explicit.head && (native === "flat") !== (explicit.head === "flat")) add(
      `The windows have ${explicit.head} heads, but ${styles[0] ?? "the chosen language"} commonly uses ${native}. Keep it only if the contrast is intended.`, ids, [], "note");
  }
  return out;
}

/** Detect overlap with the masonry piers of a gateway that sits against a straight exterior wall. */
function critiqueGatewayPiers(input: Geometry): DesignFinding[] {
  const model = convertGeometry(input, "m");
  const gateways = (model.forms ?? []).filter((form) => form.kind === "component" && form.component.type === "gateway");
  if (!gateways.length) return [];
  const findings: DesignFinding[] = [];
  for (const wall of model.walls) {
    if (wall.curveOffset || wall.glazed) continue;
    const windows = model.openings.filter(({ wallId, kind }) => wallId === wall.id && kind === "window");
    if (!windows.length) continue;
    const outside = exteriorSide(wall, model);
    if (!outside) continue;
    const [ax, ay] = wall.a, [bx, by] = wall.b;
    const length = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / length, uy = (by - ay) / length;
    for (const form of gateways) {
      if (form.kind !== "component" || form.component.type !== "gateway") continue;
      const { width, span, depth, springing } = form.component;
      const dx = form.center[0] - ax, dy = form.center[1] - ay;
      const along = dx * ux + dy * uy, outward = outside * (dx * uy - dy * ux);
      const heading = (form.rotation ?? 0) * Math.PI / 180 - Math.atan2(uy, ux);
      if (outward < 0 || outward > wall.thickness / 2 + depth / 2 + 0.5 || Math.abs(Math.sin(heading)) > 0.05) continue;
      const base = form.base - (wall.base ?? 0);
      for (const window of windows) {
        const low = window.offset, high = low + window.width;
        const pier = Math.max(
          Math.min(high, along - span / 2) - Math.max(low, along - width / 2),
          Math.min(high, along + width / 2) - Math.max(low, along + span / 2),
        );
        const height = Math.min(window.sill + window.height, base + springing) - Math.max(window.sill, base);
        if (pier <= 0.05 || height <= 0.05) continue;
        findings.push({ kind: "occluded-opening", level: "issue", elementIds: [window.id, wall.id, form.id],
          message: `${form.label} covers part of window ${window.id} with a pier. Review the portal width and window spacing against the reference.` });
      }
    }
  }
  return findings;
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

  findings.push(...critiqueFacade(model, levels));
  findings.push(...critiqueGatewayPiers(model));
  findings.push(...critiqueComposition(model));

  if (model.roof.kind === "none" && !model.slabs?.some(({ role }) => role === "roof")
    && !forms.some((form) => isRoofReplacement(form) || ["shell", "dome", "vault"].includes(form.role))) {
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
