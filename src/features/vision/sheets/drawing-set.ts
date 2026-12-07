import type { jsPDF } from "jspdf";
import type { Box3 } from "three";
import type { DrawingPreferences, Geometry } from "@/lib/vision/schemas";
import { convertGeometry } from "@/lib/geometry/units";
import { isRoofReplacement } from "@/lib/geometry/form-schema";
import { roomBoundary } from "@/lib/geometry/room-boundary";
import { insidePoint } from "@/lib/geometry/lighting";
import { isSelfIntersecting, pointInPolygon, polygonArea, segmentInsideRing } from "@/lib/geometry/validate";
import { sampleSpine } from "@/lib/geometry/parametric-form";
import type { SectionPlane } from "@/lib/geometry/camera-views";
import { withModelCapture } from "./model-view";
import { sheetDimensions, type SheetOrientation, type SheetSize } from "./model";
import { buildVectorDrawingScene } from "./vector-projection";
import { clearRoom, clearSpans, planArea, unionPlan, wallOffset, wallPlan } from "./plan-geometry";
import polygon, { type Polygon } from "polygon-clipping";

type Point = [number, number];
type Level = { id?: string; name: string; base: number };
type DrawingOptions = DrawingPreferences & { revision?: number };

function extent(points: Point[]) {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

function scaleBar(pdf: jsPDF, x: number, y: number, mmPerMetre: number, limit: number) {
  const length = [100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1].find((metres) => metres * mmPerMetre <= limit);
  if (!length) return;
  pdf.setLineDashPattern([], 0).setDrawColor("#343733").setTextColor("#343733").setLineWidth(0.5).setFontSize(9);
  pdf.line(x, y, x + length * mmPerMetre, y);
  pdf.text(`${length} m`, x, y + 4);
}

function paperScale(fit: number, requested?: number) {
  if (!requested) return fit;
  const fixed = 1000 / requested;
  if (fixed > fit + 1e-6) throw new Error(`A drawing exceeds the page at 1:${requested}. Choose a larger sheet or a smaller drawing scale.`);
  return fixed;
}

function outlinePath(pdf: jsPDF, rings: Polygon, at: (point: Point) => Point) {
  pdf.path(rings.flatMap((ring) => [
    ...ring.map((point, i) => ({ op: i ? "l" : "m", c: at(point) })),
    { op: "h", c: [] },
  ]));
}

function vectorEdges(pdf: jsPDF, projection: ReturnType<ReturnType<typeof buildVectorDrawingScene>["project"]>, at: (point: Point) => Point, emphasizeSilhouettes = false) {
  pdf.setDrawColor("#353535").setLineWidth(0.18);
  pdf.path(projection.edges.flatMap(([a, b]) => [
    { op: "m", c: at([a[0], a[1]]) }, { op: "l", c: at([b[0], b[1]]) },
  ])).stroke();
  if (emphasizeSilhouettes && projection.silhouetteEdges.length) {
    pdf.setDrawColor("#2b2d29").setLineWidth(0.34);
    pdf.path(projection.silhouetteEdges.flatMap(([a, b]) => [
      { op: "m", c: at([a[0], a[1]]) }, { op: "l", c: at([b[0], b[1]]) },
    ])).stroke();
  }
  if (projection.cutEdges.length) {
    pdf.setDrawColor("#242424").setLineWidth(0.46);
    pdf.path(projection.cutEdges.flatMap(([a, b]) => [
      { op: "m", c: at([a[0], a[1]]) }, { op: "l", c: at([b[0], b[1]]) },
    ])).stroke();
  }
}

/** Two cuts through the ground footprint centre, labelled by the direction of the ground plan's longer span. */
function modelSections(model: Geometry, options: DrawingOptions) {
  const { x0, x1, y0, y1 } = extent(model.floor);
  const vertical = { axis: "x" as const, start: x0, span: x1 - x0 };
  const horizontal = { axis: "z" as const, start: y0, span: y1 - y0 };
  const [longitudinal, cross] = x1 - x0 >= y1 - y0 ? [horizontal, vertical] : [vertical, horizontal];
  return [
    { axis: longitudinal.axis, at: longitudinal.start + longitudinal.span * (options.cutA ?? 0.5), mark: "A", name: "Longitudinal section A-A" },
    { axis: cross.axis, at: cross.start + cross.span * (options.cutB ?? 0.5), mark: "B", name: "Cross section B-B" },
  ];
}

function cutAt(bounds: Box3, section: ReturnType<typeof modelSections>[number]): SectionPlane {
  const { axis, at } = section;
  const span = bounds.max[axis] - bounds.min[axis];
  const distance = axis === "x" ? at - bounds.min.x : bounds.max.z + at;
  return { axis, position: span > 0 ? Math.min(100, Math.max(0, 100 * distance / span)) : 50, flipped: false };
}

function storeyElements(level: Level) {
  return (id: string | undefined, base: number) => id && level.id ? id === level.id : Math.abs(base - level.base) < 0.001;
}

/** Reusable model forms that need visible footprints in a furnished level plan. */
export function furnishedPlanFormIds(model: Geometry, level: Level): string[] {
  const sameLevel = (form: { levelId?: string; base: number }) => form.levelId && level.id ? form.levelId === level.id
    : Math.abs(form.base - level.base) <= 0.05;
  const fixtureSitsOnLandscape = (form: Extract<NonNullable<Geometry["forms"]>[number], { kind: "extrude" }>) =>
    (model.forms ?? []).some((support) => support.kind === "extrude" && support.role === "landscape" && sameLevel(support)
      && Math.abs(form.base - support.base - support.height) <= 0.05
      && form.outline.every((point) => pointInPolygon(point, support.outline)));
  return (model.forms ?? []).filter((form) => {
    const fixtureExtrusion = form.kind === "extrude" && form.role === "fixture";
    const belongsToLevel = form.levelId && level.id ? form.levelId === level.id
      : Math.abs(form.base - level.base) <= (fixtureExtrusion ? 0.05 : 0.001) ||
        (fixtureExtrusion && (model.slabs ?? []).some((slab) => sameLevel(slab) && Math.abs(form.base - slab.base) <= 0.05)) ||
        (fixtureExtrusion && form.kind === "extrude" && fixtureSitsOnLandscape(form));
    return belongsToLevel && (
      (form.kind === "component" && (form.component.type === "furniture" || form.component.type === "fixture" || form.component.type === "seating" || form.component.type === "staircase")) ||
      fixtureExtrusion
    );
  }).map(({ id }) => id);
}

function siteLinework(model: Geometry, ground: Level) {
  const onLevel = storeyElements(ground);
  return (model.forms ?? []).flatMap((form): { label: string; path: Point[]; closed?: boolean; width?: number; planting?: boolean }[] => {
    if (form.role !== "landscape" || !onLevel(form.levelId, form.base)) return [];
    if (form.kind === "extrude") return [{ label: form.label, path: form.outline, closed: true }];
    if (form.kind === "sweep") return [{ label: form.label, path: sampleSpine(form.spine), width: form.width }];
    if (form.kind !== "component" || form.component.type !== "landscape") return [];
    const spec = form.component;
    const w = spec.width ?? (spec.radius ? spec.radius * 2 : 2.5), d = spec.depth ?? w;
    const count = spec.shape === "bollard-row" ? Math.max(2, spec.count ?? 1) : spec.count ?? 1;
    const rotation = (form.rotation ?? 0) * Math.PI / 180;
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const paths: Point[][] = Array.from({ length: count }, (_, i) => {
      const centre = spec.shape === "bollard-row" ? Math.max(w, 2) * (i / (count - 1) - 0.5) :
        (i - (count - 1) / 2) * Math.max(w, d) * 1.35;
      const r = spec.shape === "bollard-row" ? 0.09 : spec.radius ?? Math.max(1.1, w * 0.45);
      const rx = spec.shape === "shrub" ? w / 2 : r, ry = spec.shape === "shrub" ? d / 2 : r;
      const shape: Point[] = spec.shape === "tree" || spec.shape === "shrub" || spec.shape === "bollard-row" ? Array.from({ length: 24 }, (_, j) => {
        const angle = j * Math.PI / 12;
        const crown = spec.shape === "bollard-row" ? 1 : 0.94 + 0.055 * Math.cos(angle * 7 + i);
        return [Math.cos(angle) * rx * crown, Math.sin(angle) * ry * crown];
      }) : [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
      return shape.map(([u, v]) => [form.center[0] + (u + centre) * cos - v * sin, form.center[1] + (u + centre) * sin + v * cos]);
    });
    return paths.map((path, index) => ({ label: index === 0 ? form.label : "", path, closed: true,
      planting: spec.shape === "tree" || spec.shape === "shrub" }));
  });
}

function storeyModel(model: Geometry, level: Level, ground: boolean): Geometry {
  const onLevel = storeyElements(level);
  const walls = model.walls.filter((wall) => onLevel(wall.levelId, wall.base ?? 0));
  const ids = new Set(walls.map(({ id }) => id));
  const slabs = model.slabs?.filter((slab) => !slab.role && onLevel(slab.levelId, slab.base));
  return {
    ...model, floor: slabs?.[0]?.outline ?? model.floor, walls, slabs, roof: { kind: "none", pitchDeg: 0 }, ceiling: false,
    openings: model.openings.filter(({ wallId }) => ids.has(wallId)), furniture: ground ? model.furniture : [],
    forms: model.forms?.filter((form) => form.role !== "roof" && onLevel(form.levelId, form.base)),
    columns: model.columns?.filter((column) => onLevel(column.levelId, column.base)),
    stairs: model.stairs?.filter((stair) => onLevel(stair.fromLevelId, stair.base) || Boolean(level.id && stair.toLevelId === level.id)),
    pergolas: model.pergolas?.filter((part) => onLevel(part.levelId, part.base)),
  };
}

function floorPlan(pdf: jsPDF, model: Geometry, level: Level, ground: boolean, width: number, height: number, site: boolean, options: DrawingOptions, signal: AbortSignal) {
  const onLevel = storeyElements(level);
  const walls = model.walls.filter((wall) => onLevel(wall.levelId, wall.base ?? 0));
  const slabs = (model.slabs ?? []).filter((slab) => slab.role !== "roof" &&
    (site || !ground || slab.role !== "site") && onLevel(slab.levelId, slab.base));
  const wallGeometry = wallPlan(walls, model.openings);
  const wallPaths = wallGeometry.walls;
  const cuts = ground && !site ? modelSections(model, options) : [];
  const wallPoints = wallPaths.flatMap(({ path }) => path.points());
  const columns = (model.columns ?? []).filter((column) => onLevel(column.levelId, column.base));
  const landscape = site ? [...siteLinework(model, level), ...(model.siteEvidence?.paths ?? []).map((path) => ({
    label: path.label, path: path.points, width: path.width, closed: false,
  }))] : [];
  const surveyBoundary = site && model.siteEvidence?.boundary && !isSelfIntersecting(model.siteEvidence.boundary) ? model.siteEvidence.boundary : [];
  const entries = site ? (model.stairs ?? []).filter((stair) => stair.toLevelId === level.id && stair.base < level.base && !stair.fromLevelId) : [];
  const footprint = ground && !wallPoints.length ? model.floor : [];
  const points = [...wallPoints, ...wallGeometry.envelope.flat(2), ...footprint, ...columns.map(({ at }) => at),
    ...slabs.flatMap(({ outline }) => outline), ...landscape.flatMap(({ path }) => path), ...entries.flatMap(({ path }) => path), ...surveyBoundary];
  if (!points.length) return;
  const { x0, x1, y0, y1 } = extent(points);
  const scale = paperScale(Math.min((width - 56) / Math.max(x1 - x0, 0.1), (height - 87) / Math.max(y1 - y0, 0.1)), options.scale);
  const at = ([x, y]: Point): Point => [width / 2 + (x - (x0 + x1) / 2) * scale, (height + 12) / 2 - (y - (y0 + y1) / 2) * scale];
  const polyline = (path: Point[], closed = false, style = "S") => {
    if (path.length < 2) return;
    const [start, ...rest] = path.map(at);
    let previous = start;
    pdf.lines(rest.map((point) => {
      const delta = [point[0] - previous[0], point[1] - previous[1]];
      previous = point;
      return delta;
    }), ...start, [1, 1], style, closed);
  };
  const colour = options.style === "colour" || options.style === "furnished";
  const concept = options.style === "concept";
  pdf.setLineWidth(0.24).setDrawColor(colour ? "#9c9e93" : "#888888").setFillColor(colour ? "#eeeae0" : "#ffffff");
  polyline(footprint, true, "FD");
  for (const slab of slabs) {
    pdf.setFillColor(slab.role === "site" ? colour ? "#dce6d8" : "#ededed" : colour ? "#eeeae0" : "#ffffff");
    outlinePath(pdf, [slab.outline, ...(slab.holes ?? [])], at);
    pdf.fillStrokeEvenOdd();
  }
  pdf.setFillColor("#51554e");
  for (const column of columns) pdf.circle(...at(column.at), column.radius * scale, "F");
  const furnishedBounds: ReturnType<typeof extent>[] = [];
  const rectangle = (cx: number, cy: number, w: number, d: number, rotation: number) => {
    const theta = rotation * Math.PI / 180, c = Math.cos(theta), s = Math.sin(theta);
    const corners: Point[] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    const outline: Point[] = corners.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
    furnishedBounds.push(extent(outline));
    polyline(outline, true, "FD");
  };
  if (!site) {
    pdf.setDrawColor(colour ? "#8a7662" : "#686868").setFillColor(options.style === "furnished" ? "#ae977c" : colour ? "#d5c9b6" : "#ededed").setLineWidth(0.24);
    if (ground) for (const item of model.furniture) rectangle(item.x, item.y, item.w, item.d, item.rotation);
    const planForms = new Set(furnishedPlanFormIds(model, level));
    if (planForms.size) {
      const projection = buildVectorDrawingScene(model, planForms);
      try {
        const { min, max } = projection.bounds;
        const cx = (min.x + max.x) / 2, cy = -(min.z + max.z) / 2;
        pdf.setLineWidth(0.18);
        for (const [a, b] of projection.project("top", undefined, signal).edges) {
          const line: Point[] = [[cx + a[0], cy + a[1]], [cx + b[0], cy + b[1]]];
          furnishedBounds.push(extent(line));
          polyline(line);
        }
      } finally {
        projection.dispose();
      }
    }
    pdf.setDrawColor("#666666").setLineWidth(0.2);
    for (const stair of model.stairs ?? []) {
      const up = onLevel(stair.fromLevelId, stair.base);
      if (!up && !(stair.toLevelId && stair.toLevelId === level.id)) continue;
      const path = up ? stair.path : stair.path.toReversed();
      const segments = path.slice(1).map((b, i) => {
        const a = path[i], dx = b[0] - a[0], dy = b[1] - a[1];
        return { a, b, dx, dy, length: Math.hypot(dx, dy) };
      }).filter(({ length }) => length > 0);
      if (!segments.length) continue;
      const total = segments.reduce((sum, { length }) => sum + length, 0);
      const count = Math.max(3, Math.min(40, Math.round((stair.top - stair.base) / 0.17)));
      let travelled = 0;
      for (const { a, b, dx, dy, length } of segments) {
        const nx = -dy * stair.width / (2 * length), ny = dx * stair.width / (2 * length);
        for (const side of [-1, 1]) polyline([[a[0] + nx * side, a[1] + ny * side], [b[0] + nx * side, b[1] + ny * side]]);
        for (let step = Math.ceil(travelled * count / total); step <= (travelled + length) * count / total; step++) {
          const t = (step * total / count - travelled) / length;
          const x = a[0] + dx * t, y = a[1] + dy * t;
          polyline([[x + nx, y + ny], [x - nx, y - ny]]);
        }
        travelled += length;
      }
      pdf.setLineWidth(0.35);
      polyline(path);
      const { b, dx, dy, length } = segments.at(-1)!;
      const back = Math.min(length, stair.width / 3);
      const arrow: Point = [b[0] - dx * back / length, b[1] - dy * back / length];
      polyline([[arrow[0] - dy * back / (2 * length), arrow[1] + dx * back / (2 * length)], b,
        [arrow[0] + dy * back / (2 * length), arrow[1] - dx * back / (2 * length)]]);
      pdf.setFontSize(8).text(up ? "UP" : "DOWN", ...at(path[0]), { baseline: "bottom" });
      pdf.setLineWidth(0.2);
    }
  }
  pdf.setLineWidth(0.35).setDrawColor("#292929").setFillColor(concept ? "#ffffff" : colour ? "#bfb9ac" : "#bababa");
  for (const solid of wallGeometry.solid) {
    outlinePath(pdf, solid, at);
    pdf.fillStrokeEvenOdd();
  }
  for (const { wall, path, openings } of wallPaths) {
    for (const opening of openings) {
      const start = Math.min(opening.offset, path.length);
      const end = Math.min(start + opening.width, path.length);
      if (end <= start) continue;
      pdf.setLineWidth(0.18).setDrawColor(colour ? "#426a75" : "#484848");
      const recess = Math.max(-wall.thickness / 3, Math.min(wall.thickness / 3, opening.recess ?? 0));
      if (opening.kind === "window") {
        const inset = Math.min(wall.thickness * 0.22, 0.06);
        const first = wallOffset(path, start, end, recess - inset);
        const second = wallOffset(path, start, end, recess + inset);
        polyline([...first, ...second.reverse()], true);
      } else if (opening.kind === "door" && opening.assembly !== "open") {
        const [a, b] = [path.frame(start / path.length).point, path.frame(end / path.length).point];
        if (!opening.swing) {
          polyline([a, b]);
          continue;
        }
        const [hinge, jamb] = opening.swing.hinge === "start" ? [a, b] : [b, a];
        const dx = jamb[0] - hinge[0], dy = jamb[1] - hinge[1];
        const sign = (opening.swing.hinge === "start" ? 1 : -1) * (opening.swing.side === "left" ? 1 : -1);
        const open: Point = [hinge[0] - dy * sign, hinge[1] + dx * sign];
        polyline([hinge, open]);
        const k = 0.55228475;
        const c1: Point = [jamb[0] - dy * sign * k, jamb[1] + dx * sign * k];
        const c2: Point = [open[0] + dx * k, open[1] + dy * k];
        pdf.path([{ op: "m", c: at(jamb) }, { op: "c", c: [...at(c1), ...at(c2), ...at(open)] }]).stroke();
      }
    }
  }
  pdf.setTextColor("#343733").setFontSize(9);
  if (site) {
    if (surveyBoundary.length) {
      pdf.setDrawColor("#535353").setLineWidth(0.4).setLineDashPattern([3, 1, 0.5, 1], 0);
      polyline(surveyBoundary, true);
      pdf.setLineDashPattern([], 0);
      pdf.text("Surveyed parcel boundary", width - 16, height - 9, { align: "right" });
    }
    const plantingLabels = new Set<string>();
    const plantingBounds: ReturnType<typeof extent>[] = [];
    for (const feature of landscape) {
      pdf.setDrawColor("#687468").setFillColor("#e1e9df").setLineWidth(feature.width ? feature.width * scale : 0.2);
      polyline(feature.path, feature.closed, feature.closed ? "FD" : "S");
      if ("planting" in feature && feature.planting) {
        if (feature.label) plantingLabels.add(feature.label);
        plantingBounds.push(extent(feature.path.map(at)));
      } else if (feature.label) pdf.text(feature.label, ...at(feature.closed ? insidePoint(feature.path) : feature.path[Math.floor(feature.path.length / 2)]),
        { align: "center", maxWidth: width / 4 });
    }
    for (const slab of slabs.filter(({ role }) => role === "site")) {
      const center = insidePoint(slab.outline, slab.holes);
      const { y0, y1 } = extent(slab.outline);
      const halfLabel = Math.min(pdf.getTextWidth(slab.label), width / 4) / 2;
      const point = [0, -0.2, 0.2, -0.35, 0.35].map((shift): Point => [center[0], center[1] + shift * (y1 - y0)])
        .find((p) => {
          if (!pointInPolygon(p, slab.outline) || slab.holes?.some((hole) => pointInPolygon(p, hole))) return false;
          const [x, y] = at(p);
          return plantingBounds.every((b) => x + halfLabel < b.x0 || x - halfLabel > b.x1 || y + 2 < b.y0 || y - 3 > b.y1);
        });
      pdf.text(slab.label, ...at(point ?? center), { align: "center", maxWidth: width / 4 });
    }
    if (plantingLabels.size) {
      pdf.setDrawColor("#687468").setFillColor("#e1e9df").setLineWidth(0.2).circle(17.2, height - 27, 1.25, "FD");
      pdf.setFontSize(8).text([...plantingLabels].join(" · "), 20, height - 26, { maxWidth: width / 3 }).setFontSize(9);
    }
    pdf.setDrawColor("#5d645d").setLineWidth(0.45);
    for (const entry of entries) {
      polyline(entry.path);
      const start = at(entry.path[0]);
      pdf.text(entry.label, start[0], start[1] + 3, { align: "center", maxWidth: width / 4 });
    }
    const northDeg = options.northDeg ?? model.siteEvidence?.northDeg;
    if (northDeg !== undefined) {
      const angle = northDeg * Math.PI / 180;
      const x = width - 22, y = height - 22, dx = Math.sin(angle), dy = -Math.cos(angle);
      const endpoint: Point = [x + dx * 10, y + dy * 10];
      pdf.line(x - dx * 4, y - dy * 4, ...endpoint);
      pdf.line(...endpoint, x + dx * 6 - dy * 2, y + dy * 6 + dx * 2);
      pdf.line(...endpoint, x + dx * 6 + dy * 2, y + dy * 6 - dx * 2);
      pdf.text("N", x + dx * 14, y + dy * 14, { align: "center", baseline: "middle" });
    }
  } else {
    if (cuts.length) {
      pdf.setDrawColor("#6a7d84").setLineWidth(0.2).setLineDashPattern([2, 2], 0);
      for (const cut of cuts) {
        const ends: [Point, Point] = cut.axis === "x" ? [[cut.at, y0], [cut.at, y1]] : [[x0, cut.at], [x1, cut.at]];
        polyline(ends);
        const [from, to] = ends.map(at);
        pdf.text(cut.mark, from[0] - (cut.axis === "x" ? 0 : 3), from[1] + (cut.axis === "x" ? 4 : 0), { align: "center" });
        pdf.text(cut.mark, to[0] + (cut.axis === "x" ? 0 : 3), to[1] - (cut.axis === "x" ? 2 : 0), { align: "center" });
      }
    }
    for (const room of model.rooms ?? []) {
      const { outline } = room;
      if (room.levelId !== level.id || !outline) continue;
      const boundary = roomBoundary(model, room.levelId, outline);
      if (!boundary) continue;
      const centreline = Math.abs(polygonArea(outline));
      const structuralFloor = slabs.filter(({ role }) => !role);
      const host = structuralFloor.find(({ id }) => id === boundary.slabId);
      const clear = host ? clearRoom(outline, [[host.outline, ...(host.holes ?? [])]], wallGeometry.envelope) : undefined;
      const area = `${centreline.toFixed(1)} m² centreline${clear ? ` / ${planArea(clear).toFixed(1)} m² clear` : ""}`;
      const halfLabel = Math.max(Math.min(width / 4, pdf.getTextWidth(room.label)), pdf.getTextWidth(area),
        clear?.length ? pdf.getTextWidth("Clear spans here: 99.99 × 99.99 m") : 0) / 2;
      const centre = insidePoint(outline);
      const dx = (halfLabel + 3) / scale, dy = 13 / scale;
      const candidates: Point[] = [centre, [centre[0], centre[1] - dy], [centre[0], centre[1] + dy],
        [centre[0] + dx, centre[1]], [centre[0] - dx, centre[1]], [centre[0] + dx, centre[1] - dy], [centre[0] - dx, centre[1] - dy],
        [centre[0] + dx, centre[1] + dy], [centre[0] - dx, centre[1] + dy], [centre[0], centre[1] - dy * 2], [centre[0], centre[1] + dy * 2]];
      const roomLabels = candidates.filter(([u, v]) => {
        const left = u - (halfLabel + 1) / scale, right = u + (halfLabel + 1) / scale;
        const bottom = v - 10 / scale, top = v + 4 / scale;
        const corners: Point[] = [[left, bottom], [right, bottom], [right, top], [left, top]];
        const obstruction = furnishedBounds.some(({ x0, x1, y0, y1 }) => x0 <= right && x1 >= left && y0 <= top && y1 >= bottom);
        return !obstruction && corners.every((p, i) => segmentInsideRing(p, corners[(i + 1) % corners.length], outline, 0));
      });
      const clearPosition = roomLabels.find(([u, v]) => cuts.every(({ axis, at: cut }) => axis === "x"
        ? Math.abs(u - cut) * scale > halfLabel + 1 : (cut - v) * scale > 4 || (v - cut) * scale > 10));
      const position = clearPosition ?? roomLabels[0] ?? centre;
      const [x, y] = at(position);
      const [horizontal, vertical] = clear?.length ? clearSpans(clear, position) : [];
      const spans = horizontal && vertical ? `Clear spans here: ${horizontal.toFixed(2)} × ${vertical.toFixed(2)} m` : undefined;
      if (!clearPosition && cuts.length) {
        const textWidth = Math.max(2 * halfLabel, spans ? pdf.getTextWidth(spans) : 0);
        pdf.setFillColor(colour ? "#eeeae0" : "#ffffff").rect(x - textWidth / 2 - 0.8, y - 3, textWidth + 1.6, spans ? 12 : 8, "F");
      }
      pdf.text(room.label, x, y, { align: "center", maxWidth: width / 4 });
      pdf.text(area, x, y + 4, { align: "center" });
      if (spans) pdf.text(spans, x, y + 8, { align: "center" });
    }
  }
  scaleBar(pdf, 16, height - 16, scale, width / 5);
  if (wallPoints.length && !site && !concept) {
    const wallsExtent = extent(wallPoints);
    pdf.text(`Wall centreline extents  ${(wallsExtent.x1 - wallsExtent.x0).toFixed(2)} × ${(wallsExtent.y1 - wallsExtent.y0).toFixed(2)} m`, width - 16, height - 12, { align: "right" });
    const outside = extent(wallGeometry.envelope.flat(2));
    const [a, b] = [at([outside.x0, outside.y0]), at([outside.x1, outside.y1])];
    const [datumX, datumY] = at([x0, y1]);
    pdf.setLineDashPattern([], 0).setLineWidth(0.15).setDrawColor("#555555").setFontSize(9);
    const dimensions: [Point, Point, string, boolean][] = [
      [[a[0], datumY - 5], [b[0], datumY - 5], `${(outside.x1 - outside.x0).toFixed(2)} m`, false],
      [[datumX - 5, a[1]], [datumX - 5, b[1]], `${(outside.y1 - outside.y0).toFixed(2)} m`, true],
    ];
    for (const [start, end, text, vertical] of dimensions) {
      pdf.line(...start, ...end);
      for (const [x, y] of [start, end]) pdf.line(x - 1, y + 1, x + 1, y - 1);
      pdf.text(text, (start[0] + end[0]) / 2 - (vertical ? 2 : 0), (start[1] + end[1]) / 2 - (vertical ? 0 : 1), { align: "center", angle: vertical ? 90 : 0 });
    }
    const plates = slabs.filter(({ role }) => !role).map(({ outline, holes }) => [outline, ...(holes ?? [])]);
    if (plates.length) {
      const gross = unionPlan([...plates, ...wallGeometry.envelope]);
      const terraces = slabs.filter(({ role }) => role === "site").map(({ outline, holes }) => [outline, ...(holes ?? [])]);
      const enclosed = terraces.length ? polygon.difference(gross, ...terraces) : gross;
      pdf.text(`Gross model floor plate + walls: ${planArea(enclosed).toFixed(1)} m²`, width - 16, height - 17, { align: "right" });
    }
  }
}

export async function drawingSetPdf(input: Geometry, title: string, size: SheetSize, orientation: SheetOrientation, signal: AbortSignal,
  options: DrawingOptions = { style: "technical" }) {
  const { jsPDF } = await import("jspdf");
  const model = convertGeometry(input, "m");
  const { width, height } = sheetDimensions(size, orientation);
  const pdf = new jsPDF({ orientation, unit: "mm", format: [width, height], compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title: `${title} - Model drawing set` });
  let pages = 0;
  function sheet(name: string, note: string, measured = true) {
    signal.throwIfAborted();
    if (pages++) pdf.addPage([width, height], orientation);
    pdf.setFont("helvetica", "bold").setFontSize(19).setTextColor("#262a28").text(name, 16, 16);
    pdf.setFont("helvetica", "normal").setFontSize(10).text(title, 16, 22, { maxWidth: width - 32 });
    pdf.setFontSize(9).text(`Concept design | ${note}`, 16, 31, { maxWidth: width - 32 });
    pdf.setDrawColor("#909b90").setLineWidth(0.25).line(16, 35, width - 16, 35);
    pdf.text(`D-${String(pages).padStart(2, "0")}${options.revision ? `  |  Rev ${options.revision}` : ""}`, width - 16, 16, { align: "right" });
    if (options.scale && measured) pdf.text(`Print at actual size  |  1:${options.scale}`, width - 16, 23, { align: "right" });
  }
  const levels: Level[] = model.levels?.length ? model.levels.toSorted((a, b) => a.base - b.base) : [{ name: "Ground floor", base: 0 }];
  for (const [index, level] of levels.entries()) {
    sheet(`${level.name || `Level ${index + 1}`} plan`, `Model level +${level.base.toFixed(2)} m`);
    floorPlan(pdf, model, level, index === 0, width, height, false, options, signal);
  }
  if (options.exteriorStudies || model.siteEvidence || model.slabs?.some(({ role, base }) => role === "site" && Math.abs(base - levels[0].base) < 0.001) ||
    siteLinework(model, levels[0]).length || options.northDeg !== undefined) {
    sheet("Site context plan", model.siteEvidence ? `Survey evidence: ${model.siteEvidence.source}` :
      "Modelled ground and outdoor areas. Parcel limits and survey data are unspecified.");
    floorPlan(pdf, model, levels[0], true, width, height, true, options, signal);
  }
  const hasRoof = model.roof.kind !== "none" || model.slabs?.some(({ role }) => role === "roof")
    || model.forms?.some((form) => isRoofReplacement(form) || (form.role === "shell" && /roof/i.test(form.label)));
  const nativePitch = (model.roof.kind === "gable" || model.roof.kind === "shed") &&
    !model.forms?.some(isRoofReplacement) && !model.slabs?.some(({ role, spaceId }) => role === "roof" && spaceId === "roof")
    ? model.roof.pitchDeg : undefined;
  if (options.style !== "colour") {
    const drawing = buildVectorDrawingScene(model, undefined, options.exteriorStudies ? 3 : 2);
    try {
      const add = async (name: string, view: Parameters<typeof drawing.project>[0], cut?: SectionPlane) => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        const measured = view !== "axonometric";
        sheet(name, cut ? options.style === "concept" ? "Solid fill: cut elements. Thin lines: visible geometry beyond." : "Heavy hatch: cut elements. Thin lines: visible geometry beyond." :
          view === "axonometric" ? "Parallel axonometric projection" :
          view === "top" && nativePitch !== undefined ? `Visible roof edges | Model slope ${nativePitch}°`
            : view === "top" && !hasRoof ? "Visible upper edges | Dedicated roof geometry unspecified" : "Visible model edges", measured);
        const projection = drawing.project(view, cut, signal);
        const cx = (drawing.bounds.min.x + drawing.bounds.max.x) / 2, cy = -(drawing.bounds.min.z + drawing.bounds.max.z) / 2;
        const drainage = view === "top" ? model.roof.drainage?.map((route) => ({
          label: route.label, path: route.path.map(([x, y]): Point => [x - cx, y - cy]),
        })) ?? [] : [];
        const points = drainage.flatMap(({ path }) => path);
        const spanX = Math.max(projection.width, ...points.map(([x]) => 2 * Math.abs(x)));
        const spanY = Math.max(projection.height, ...points.map(([, y]) => 2 * Math.abs(y)));
        const scale = paperScale(Math.min((width - 56) / spanX, (height - 66) / spanY), measured ? options.scale : undefined);
        const at = ([x, y]: Point): Point => [width / 2 + x * scale, (height + 18) / 2 - y * scale];
        vectorEdges(pdf, projection, at);
        for (const route of drainage) {
          const points = route.path.map(at);
          pdf.setDrawColor("#626262").setLineWidth(0.28).setLineDashPattern([2, 1], 0);
          for (let i = 1; i < points.length; i++) pdf.line(...points[i - 1], ...points[i]);
          pdf.setLineDashPattern([], 0);
          const [x, y] = points.at(-1)!;
          pdf.circle(x, y, 1.1).setFontSize(8).text(route.label, x + 2, y - 2, { maxWidth: width / 4 });
        }
        for (const shape of projection.cutFill) {
          pdf.setFillColor("#e1e1e1").setDrawColor("#242424").setLineWidth(0.5);
          outlinePath(pdf, shape, at);
          pdf.fillStrokeEvenOdd();
          if (options.style === "concept") continue;
          pdf.saveGraphicsState();
          outlinePath(pdf, shape, at);
          pdf.clipEvenOdd();
          pdf.discardPath();
          pdf.setDrawColor("#575757").setLineWidth(0.17);
          for (let x = -height; x < width; x += 2.8) pdf.line(x, height, x + height, 0);
          pdf.restoreGraphicsState();
        }
        if (view !== "axonometric") scaleBar(pdf, 16, height - 16, scale, width / 5);
        if (view !== "top" && view !== "axonometric") {
          const modelHeight = drawing.bounds.max.y;
          const [, datumY] = at([0, projection.datumY]);
          pdf.setDrawColor("#666666").setLineWidth(0.2).setFontSize(8);
          pdf.line(16, datumY, width - 16, datumY);
          const datums = new Map([0, ...levels.map(({ base }) => base)].map((base) => [base, ""]));
          if (drawing.roofHeight !== undefined && Math.abs(drawing.roofHeight - modelHeight) > 0.05) datums.set(drawing.roofHeight, "ROOF ");
          datums.set(modelHeight, "TOP ");
          const labels = [...datums].sort(([a], [b]) => b - a);
          let baseline = 34;
          for (const [index, [elevation, label]] of labels.entries()) {
            const [right, y] = at([projection.width / 2 / 1.08, projection.datumY + elevation]);
            const rail = width - 25;
            const textY = Math.max(baseline, Math.min(height - 26 - (labels.length - index - 1) * 4, y));
            pdf.setLineWidth(0.13).line(Math.min(right + 1, rail - 2), y, rail - 2, y);
            pdf.line(rail - 2, y, rail, textY);
            pdf.text(`${label}${elevation >= 0 ? "+" : ""}${elevation.toFixed(2)} m`, rail + 1.2, textY, { baseline: "middle" });
            baseline = textY + 4;
          }
          if (projection.visibleFinishes.length) pdf.text(`Visible assigned finishes: ${projection.visibleFinishes.join(", ")}`, width - 16, height - 12,
            { align: "right", maxWidth: width / 2 });
        }
      };
      if (hasRoof || options.exteriorStudies) await add("Roof plan", "top");
      for (const side of ["front", "rear", "left", "right"] as const) await add(`${side[0].toUpperCase()}${side.slice(1)} elevation`, side);
      for (const section of modelSections(model, options)) await add(section.name, "section", cutAt(drawing.bounds, section));
      if (options.exteriorStudies) {
        sheet("Exterior hidden-line perspective", "Visible model edges and vector tone | Scale varies with depth", false);
        const projection = drawing.project("human-eye", undefined, signal, true);
        const bounds = extent(projection.edges.flatMap(([a, b]) => [[a[0], a[1]], [b[0], b[1]]]));
        if (projection.edges.length) {
          const scale = Math.min((width - 60) / Math.max(0.01, bounds.x1 - bounds.x0),
            (height - 72) / Math.max(0.01, bounds.y1 - bounds.y0));
          const x = (bounds.x0 + bounds.x1) / 2, y = (bounds.y0 + bounds.y1) / 2;
          const at = ([u, v]: Point): Point => [width / 2 + (u - x) * scale, (height + 22) / 2 - (v - y) * scale];
          if (projection.tone.length) {
            pdf.setFillColor("#efeee9");
            pdf.path(projection.tone.flatMap((triangle) => [
              ...triangle.map(([u, v], i) => ({ op: i ? "l" : "m", c: at([u, v]) })),
              { op: "h", c: [] },
            ])).fill();
          }
          if (projection.hatchEdges.length) {
            pdf.setDrawColor("#969188").setLineWidth(0.12);
            pdf.path(projection.hatchEdges.flatMap(([a, b]) => [
              { op: "m", c: at([a[0], a[1]]) }, { op: "l", c: at([b[0], b[1]]) },
            ])).stroke();
          }
          vectorEdges(pdf, projection, at, true);
        }

        sheet("Façade study and material palette", "Model frontage | Assigned finishes and colour references");
        const front = drawing.project("front", undefined, signal);
        const scale = paperScale(Math.min((width - 52) / front.width, (height - 114) / front.height), options.scale);
        vectorEdges(pdf, front, ([x, y]) => [width / 2 + x * scale, height / 2 - 12 - y * scale]);
        const finishColours = new Map<string, string>([
          ["Wall colour", model.materials.walls], [`Roof ${model.roof.material ?? "colour"}`, model.materials.roof],
        ]);
        for (const { material, color } of model.elementMaterials ?? []) if (!finishColours.has(material)) finishColours.set(material, color);
        const palette = [...finishColours].slice(0, 8);
        const columns = Math.min(4, palette.length);
        for (const [i, [name, color]] of palette.entries()) {
          const x = 16 + i % columns * (width - 32) / columns, y = height - 44 + 13 * Math.floor(i / columns);
          pdf.setFillColor(color).setDrawColor("#565a55").setLineWidth(0.2).rect(x, y, 8, 6, "FD");
          pdf.setTextColor("#353535").setFontSize(8).text(name, x + 11, y + 4, { maxWidth: (width - 32) / columns - 14 });
        }
        scaleBar(pdf, 16, height - 12, scale, width / 5);

        if (model.design?.intent || model.design?.principles?.length) {
          sheet("Architectural concept", "Parallel model projection and recorded design decisions", false);
          const axon = drawing.project("axonometric", undefined, signal);
          const scale = Math.min((width - 64) / axon.width, (height - 107) / axon.height);
          vectorEdges(pdf, axon, ([x, y]) => [width / 2 + x * scale, height / 2 - y * scale]);
          pdf.setFontSize(9).setTextColor("#323533");
          if (model.design.intent) pdf.text(model.design.intent, 16, height - 41, { maxWidth: width - 32 });
          if (model.design.principles?.length) pdf.text(model.design.principles.map((name) => name.replaceAll("-", " ")).join("  /  "),
            16, height - 17, { maxWidth: width - 32 });
        }
      }
      drawing.hideRoof();
      await add("Roof-off axonometric", "axonometric");
      if ((options.exploded || options.exteriorStudies) && drawing.explodeStoreys()) await add("Exploded storeys", "axonometric");
    } finally {
      drawing.dispose();
    }
  } else await withModelCapture(model, signal, async (capture, bounds, hideRoof) => {
    async function addCapture(name: string, view: Parameters<typeof capture>[0], cut?: SectionPlane) {
      sheet(name, view === "axonometric" ? "Model projection" : "Orthographic model view", view !== "axonometric");
      const { image, widthM } = await capture(view, cut);
      const fit = Math.min(width - 32, (height - 61) * 4 / 3);
      const imageWidth = widthM && options.scale && view !== "axonometric" ? widthM * paperScale(fit / widthM, options.scale) : fit;
      const imageHeight = imageWidth * 3 / 4;
      pdf.addImage(new Uint8Array(await image.arrayBuffer()), "PNG", (width - imageWidth) / 2, (height + 16 - imageHeight) / 2, imageWidth, imageHeight);
      if (widthM && view !== "axonometric") scaleBar(pdf, 16, height - 16, imageWidth / widthM, width / 5);
    }
    if (hasRoof) {
      await addCapture("Roof plan", "top");
    }
    await addCapture("Front elevation", "front");
    await addCapture("Rear elevation", "rear");
    await addCapture("Left elevation", "left");
    await addCapture("Right elevation", "right");
    for (const section of modelSections(model, options)) await addCapture(section.name, "section", cutAt(bounds, section));
    hideRoof();
    await addCapture("Roof-off axonometric", "axonometric");
  }, true);
  if (options.style === "colour" && options.exploded && levels.length > 1) {
    const scene = buildVectorDrawingScene(model);
    try {
      if (scene.explodeStoreys()) {
        sheet("Exploded storeys", "Parallel axonometric projection with separation between storeys", false);
        const projection = scene.project("axonometric", undefined, signal);
        const scale = Math.min((width - 56) / projection.width, (height - 66) / projection.height);
        vectorEdges(pdf, projection, ([x, y]) => [width / 2 + x * scale, (height + 18) / 2 - y * scale]);
      }
    } finally {
      scene.dispose();
    }
  }
  if (options.style === "material") {
    for (const [index, level] of levels.entries()) {
      const isolated = storeyModel(model, level, index === 0);
      if (!isolated.walls.length && !isolated.slabs?.length) continue;
      await withModelCapture(isolated, signal, async (capture, bounds) => {
        const heightOfCut = level.base + 1.2;
        const span = bounds.max.y - bounds.min.y;
        const position = span > 0 ? Math.max(0, Math.min(100, 100 * (bounds.max.y - heightOfCut) / span)) : 0;
        const cut = position > 0 ? { axis: "y" as const, position, flipped: false } : undefined;
        sheet(`${level.name} material plan`, "Model finish textures and furnishings");
        const { image, widthM } = await capture("top", cut);
        const fit = Math.min(width - 32, (height - 66) * 4 / 3);
        const w = widthM ? widthM * paperScale(fit / widthM, options.scale) : fit;
        pdf.addImage(new Uint8Array(await image.arrayBuffer()), "PNG", (width - w) / 2, (height + 16 - w * 0.75) / 2, w, w * 0.75);
        if (widthM) scaleBar(pdf, 16, height - 16, w / widthM, width / 5);
      });
    }
  }
  if (options.perspectives) {
    await withModelCapture(model, signal, async (capture, bounds) => {
      for (const section of modelSections(model, options)) {
        sheet(`Sectional perspective ${section.mark}-${section.mark}`, "Perspective illustration of the section cut", false);
        const { image } = await capture("sectional-perspective", cutAt(bounds, section));
        const w = Math.min(width - 32, (height - 66) * 4 / 3);
        pdf.addImage(new Uint8Array(await image.arrayBuffer()), "PNG", (width - w) / 2, (height + 16 - w * 0.75) / 2, w, w * 0.75);
      }
    });
  }
  return pdf.output("blob");
}
