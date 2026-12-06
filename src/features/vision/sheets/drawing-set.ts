import type { jsPDF } from "jspdf";
import type { Box3 } from "three";
import type { Geometry } from "@/lib/vision/schemas";
import { wallPath } from "@/lib/geometry/wall-path";
import { convertGeometry } from "@/lib/geometry/units";
import { roomBoundary } from "@/lib/geometry/room-boundary";
import { insidePoint } from "@/lib/geometry/lighting";
import { pointInPolygon, polygonArea } from "@/lib/geometry/validate";
import type { SectionPlane } from "@/lib/geometry/camera-views";
import { withModelCapture } from "./model-view";
import { sheetDimensions, type SheetOrientation, type SheetSize } from "./model";

type Point = [number, number];
type Level = { id?: string; name: string; base: number };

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

/** Two cuts through the ground footprint centre, labelled by the direction of the ground plan's longer span. */
function modelSections(model: Geometry) {
  const { x0, x1, y0, y1 } = extent(model.floor);
  const vertical = { axis: "x" as const, at: (x0 + x1) / 2 };
  const horizontal = { axis: "z" as const, at: (y0 + y1) / 2 };
  const [longitudinal, cross] = x1 - x0 >= y1 - y0 ? [horizontal, vertical] : [vertical, horizontal];
  return [
    { ...longitudinal, mark: "A", name: "Longitudinal section A-A" },
    { ...cross, mark: "B", name: "Cross section B-B" },
  ];
}

function cutAt(bounds: Box3, section: ReturnType<typeof modelSections>[number]): SectionPlane {
  const { axis, at } = section;
  const span = bounds.max[axis] - bounds.min[axis];
  const distance = axis === "x" ? at - bounds.min.x : bounds.max.z + at;
  return { axis, position: span > 0 ? Math.min(100, Math.max(0, 100 * distance / span)) : 50, flipped: false };
}

function floorPlan(pdf: jsPDF, model: Geometry, level: Level, ground: boolean, width: number, height: number, site: boolean) {
  const onLevel = (id: string | undefined, base: number) => id && level.id ? id === level.id : Math.abs(base - level.base) < 0.001;
  const walls = model.walls.filter((wall) => onLevel(wall.levelId, wall.base ?? 0));
  const slabs = (model.slabs ?? []).filter((slab) => slab.role !== "roof" &&
    (site || !ground || slab.role !== "site") && onLevel(slab.levelId, slab.base));
  const wallPaths = walls.map((wall) => ({ wall, path: wallPath(wall) })).filter(({ path }) => path.length > 0);
  const cuts = ground && !site ? modelSections(model) : [];
  const wallPoints = wallPaths.flatMap(({ path }) => path.points());
  const columns = (model.columns ?? []).filter((column) => onLevel(column.levelId, column.base));
  const footprint = ground && !wallPoints.length ? model.floor : [];
  const points = [...wallPoints, ...footprint, ...columns.map(({ at }) => at), ...slabs.flatMap(({ outline }) => outline)];
  if (!points.length) return;
  const { x0, x1, y0, y1 } = extent(points);
  const scale = Math.min((width - 40) / Math.max(x1 - x0, 0.1), (height - 72) / Math.max(y1 - y0, 0.1));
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
  pdf.setLineWidth(0.24).setDrawColor("#9c9e93").setFillColor("#eeeae0");
  polyline(footprint, true, "FD");
  for (const slab of slabs) {
    pdf.setFillColor(slab.role === "site" ? "#dce6d8" : "#eeeae0");
    polyline(slab.outline, true, "FD");
    pdf.setFillColor("#ffffff");
    for (const hole of slab.holes ?? []) polyline(hole, true, "FD");
  }
  pdf.setFillColor("#51554e");
  for (const column of columns) pdf.circle(...at(column.at), column.radius * scale, "F");
  const rectangle = (cx: number, cy: number, w: number, d: number, rotation: number) => {
    const theta = rotation * Math.PI / 180, c = Math.cos(theta), s = Math.sin(theta);
    const corners: Point[] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    polyline(corners.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]), true, "FD");
  };
  if (!site) {
    pdf.setDrawColor("#8a7662").setFillColor("#d5c9b6").setLineWidth(0.24);
    if (ground) for (const item of model.furniture) rectangle(item.x, item.y, item.w, item.d, item.rotation);
    for (const form of model.forms ?? []) {
      if (form.kind !== "component" || form.component.type !== "furniture" || !onLevel(form.levelId, form.base)) continue;
      const { width: w, depth: d, count = 1 } = form.component;
      for (let i = 0; i < count; i++) {
        const rotation = form.rotation ?? 0;
        const shift = (i - (count - 1) / 2) * w * 1.15, angle = rotation * Math.PI / 180;
        rectangle(form.center[0] + shift * Math.cos(angle), form.center[1] + shift * Math.sin(angle), w, d, rotation);
      }
    }
    pdf.setDrawColor("#65757c").setLineWidth(0.4);
    for (const stair of model.stairs ?? []) if (onLevel(stair.fromLevelId, stair.base)) polyline(stair.path);
  }
  for (const { wall, path } of wallPaths) {
    const wallStroke = (from: number, to: number) => {
      if (to <= from) return;
      pdf.setLineWidth(Math.min(1.4, Math.max(0.35, wall.thickness * scale))).setDrawColor("#343733");
      polyline(path.points(from / path.length, to / path.length));
    };
    const openings = model.openings.filter(({ wallId }) => wallId === wall.id).sort((a, b) => a.offset - b.offset);
    let offset = 0;
    for (const opening of openings) {
      const start = Math.min(opening.offset, path.length);
      const end = Math.min(start + opening.width, path.length);
      wallStroke(offset, start);
      if (opening.kind === "window" && end > start) {
        pdf.setLineWidth(0.35).setDrawColor("#426a75");
        polyline(path.points(start / path.length, end / path.length));
      }
      offset = Math.max(offset, end);
    }
    wallStroke(offset, path.length);
  }
  pdf.setTextColor("#343733").setFontSize(9);
  if (site) {
    for (const slab of slabs.filter(({ role }) => role === "site")) {
      pdf.text(slab.label, ...at(insidePoint(slab.outline, slab.holes)), { align: "center", maxWidth: width / 4 });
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
      if (room.levelId !== level.id || !outline || !roomBoundary(model, room.levelId, outline)) continue;
      const area = `${Math.abs(polygonArea(outline)).toFixed(1)} m²`;
      const halfLabel = Math.min(width / 8, Math.max(pdf.getTextWidth(room.label), pdf.getTextWidth(area)) / 2);
      const centre = insidePoint(outline);
      const step = Math.max(halfLabel + 3, 10) / scale;
      const candidates: Point[] = [centre, [centre[0] + step, centre[1] + step], [centre[0] - step, centre[1] + step],
        [centre[0] + step, centre[1] - step], [centre[0] - step, centre[1] - step]];
      const position = candidates.find((point) => pointInPolygon(point, outline) &&
        cuts.every(({ axis, at: cut }) => Math.abs(point[axis === "x" ? 0 : 1] - cut) * scale > (axis === "x" ? halfLabel + 1 : 6)) &&
        wallPaths.every(({ wall, path }) => (path.project(point).distance - wall.thickness / 2) * scale > halfLabel + 1)) ?? centre;
      const [x, y] = at(position);
      pdf.text(room.label, x, y, { align: "center", maxWidth: width / 4 });
      pdf.text(area, x, y + 4, { align: "center" });
    }
  }
  scaleBar(pdf, 16, height - 16, scale, width / 5);
  if (wallPoints.length && !site) {
    const wallsExtent = extent(wallPoints);
    pdf.text(`Wall centreline extents  ${(wallsExtent.x1 - wallsExtent.x0).toFixed(2)} × ${(wallsExtent.y1 - wallsExtent.y0).toFixed(2)} m`, width - 16, height - 12, { align: "right" });
  }
}

export async function drawingSetPdf(input: Geometry, title: string, size: SheetSize, orientation: SheetOrientation, signal: AbortSignal) {
  const { jsPDF } = await import("jspdf");
  const model = convertGeometry(input, "m");
  const { width, height } = sheetDimensions(size, orientation);
  const pdf = new jsPDF({ orientation, unit: "mm", format: [width, height], compress: true, putOnlyUsedFonts: true });
  pdf.setProperties({ title: `${title} - Model drawing set` });
  let pages = 0;
  function sheet(name: string, note: string) {
    signal.throwIfAborted();
    if (pages++) pdf.addPage([width, height], orientation);
    pdf.setFont("helvetica", "bold").setFontSize(19).setTextColor("#262a28").text(name, 16, 16);
    pdf.setFont("helvetica", "normal").setFontSize(10).text(title, 16, 22, { maxWidth: width - 32 });
    pdf.setFontSize(9).text(`Concept design | ${note}`, 16, 31, { maxWidth: width - 32 });
    pdf.setDrawColor("#909b90").setLineWidth(0.25).line(16, 35, width - 16, 35);
    pdf.text(String(pages).padStart(2, "0"), width - 16, 16, { align: "right" });
  }
  const levels: Level[] = model.levels?.length ? model.levels.toSorted((a, b) => a.base - b.base) : [{ name: "Ground floor", base: 0 }];
  for (const [index, level] of levels.entries()) {
    sheet(`${level.name || `Level ${index + 1}`} plan`, `Model level +${level.base.toFixed(2)} m`);
    floorPlan(pdf, model, level, index === 0, width, height, false);
  }
  if (model.slabs?.some(({ role, base }) => role === "site" && Math.abs(base - levels[0].base) < 0.001)) {
    sheet("Site context plan", "Modelled ground and outdoor areas. Parcel limits and survey data are unspecified.");
    floorPlan(pdf, model, levels[0], true, width, height, true);
  }
  await withModelCapture(model, signal, async (capture, bounds, hideRoof) => {
    async function addCapture(name: string, view: Parameters<typeof capture>[0], cut?: SectionPlane) {
      sheet(name, view === "axonometric" ? "Model projection" : "Orthographic model view");
      const { image, widthM } = await capture(view, cut);
      const imageWidth = Math.min(width - 32, (height - 61) * 4 / 3);
      const imageHeight = imageWidth * 3 / 4;
      pdf.addImage(new Uint8Array(await image.arrayBuffer()), "PNG", (width - imageWidth) / 2, (height + 16 - imageHeight) / 2, imageWidth, imageHeight);
      if (widthM && view !== "axonometric") scaleBar(pdf, 16, height - 16, imageWidth / widthM, width / 5);
    }
    if (model.roof.kind !== "none" || model.slabs?.some(({ role }) => role === "roof") || model.forms?.some(({ role }) => role === "roof")) {
      await addCapture("Roof plan", "top");
    }
    await addCapture("Front elevation", "front");
    await addCapture("Rear elevation", "rear");
    await addCapture("Left elevation", "left");
    await addCapture("Right elevation", "right");
    for (const section of modelSections(model)) await addCapture(section.name, "section", cutAt(bounds, section));
    hideRoof();
    await addCapture("Roof-off axonometric", "axonometric");
  }, true);
  return pdf.output("blob");
}
