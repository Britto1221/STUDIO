import polygonClipping, { type Polygon } from "polygon-clipping";
import { shapePoints } from "@/lib/geometry/building";
import type { ElementShape } from "@/lib/vision/schemas";

// Geometric scoring of recognised outlines against a manual annotation of the same photo. The annotation is
// ground truth for scoring only; it is never an input to the reconstruction. Everything is in the plan frame
// of the photo (x across times aspect, y up), so areas are comparable within one photo.

type P = [number, number];
export type Outline = { id: string; label: string; type: string; shape: ElementShape };

const ROOMISH = (o: Outline) => !/stair|step|door|window|opening/i.test(`${o.type} ${o.label}`) && o.shape.kind !== "polyline" && o.shape.kind !== "arc";
const ring = (o: Outline, aspect: number): Polygon => {
  const pts = shapePoints(o.shape, aspect, 72).points;
  return [[...pts, pts[0]] as [number, number][]];
};
const area = (polys: [number, number][][][]) => polys.reduce((sum, poly) => sum + poly.reduce((s, r, i) => {
  let a = 0;
  for (let k = 0; k < r.length - 1; k++) a += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1];
  return s + (i === 0 ? 1 : -1) * Math.abs(a / 2);
}, 0), 0);

export function iou(a: Polygon, b: Polygon) {
  const inter = area(polygonClipping.intersection(a, b));
  const union = area(polygonClipping.union(a, b));
  return union > 0 ? inter / union : 0;
}

/**
 * Per ground-truth room: the best-overlapping recognised outline and its IoU. Rooms with IoU >= 0.5 are found.
 * Recognised room outlines that overlap no ground-truth room by IoU >= 0.3 are false. Pairs of recognised rooms
 * that overlap each other by more than 20% of the smaller are recorded as conflicts.
 */
export function scoreOutlines(found: Outline[], truth: Outline[], aspect: number) {
  const gt = truth.filter(ROOMISH).map((o) => ({ o, p: ring(o, aspect) }));
  const pr = found.filter(ROOMISH).map((o) => ({ o, p: ring(o, aspect) }));
  const rooms = gt.map(({ o, p }) => {
    const best = pr.map((x) => ({ x, v: iou(p, x.p) })).sort((a, b) => b.v - a.v)[0];
    return { truth: o.label, found: best && best.v > 0 ? best.x.o.label : null, iou: best ? +best.v.toFixed(2) : 0, curveKept: !["circle", "ellipse"].includes(o.shape.kind) || (best ? ["circle", "ellipse"].includes(best.x.o.shape.kind) || (best.x.o.shape.points?.length ?? 0) >= 12 : false) };
  });
  const falseRooms = pr.filter((x) => !gt.some((g) => iou(g.p, x.p) >= 0.3)).map((x) => x.o.label);
  const conflicts: string[] = [];
  for (let i = 0; i < pr.length; i++) for (let j = i + 1; j < pr.length; j++) {
    const inter = area(polygonClipping.intersection(pr[i].p, pr[j].p));
    const smaller = Math.min(area([pr[i].p as [number, number][][]]), area([pr[j].p as [number, number][][]]));
    if (smaller > 0 && inter / smaller > 0.2) conflicts.push(`${pr[i].o.label} / ${pr[j].o.label}`);
  }
  const found05 = rooms.filter((r) => r.iou >= 0.5).length;
  return {
    rooms, falseRooms, conflicts,
    summary: {
      truthRooms: gt.length, recognisedRooms: pr.length, found: found05,
      recall: +(found05 / Math.max(1, gt.length)).toFixed(2),
      meanIou: +(rooms.reduce((s, r) => s + r.iou, 0) / Math.max(1, rooms.length)).toFixed(2),
      falseRooms: falseRooms.length, conflicts: conflicts.length,
      curvesKept: rooms.filter((r) => r.curveKept).length + "/" + rooms.length,
    },
  };
}

/** SVG drawing of outlines over a photo (normalised image coordinates), for a side-by-side visual check. */
export function overlaySvg(width: number, height: number, layers: { outlines: Outline[]; colour: string; dash?: boolean }[]) {
  const px = ([x, y]: P) => `${(x * width).toFixed(1)},${(y * height).toFixed(1)}`;
  const body = layers.flatMap(({ outlines, colour, dash }) => outlines.map((o) => {
    const style = `fill="${colour}" fill-opacity="0.12" stroke="${colour}" stroke-width="5"${dash ? ' stroke-dasharray="14 10"' : ""}`;
    const s = o.shape;
    let el: string;
    if ((s.kind === "circle" || s.kind === "ellipse") && s.center && s.radiusX) {
      const rx = s.radiusX * width, ry = s.kind === "circle" ? rx : (s.radiusY ?? s.radiusX) * height;
      el = `<ellipse cx="${s.center[0] * width}" cy="${s.center[1] * height}" rx="${rx}" ry="${ry}" ${style}/>`;
    } else if (s.kind === "polygon") el = `<polygon points="${s.points.map(px).join(" ")}" ${style}/>`;
    else el = `<polyline points="${s.points.map(px).join(" ")}" ${style.replace(/fill="[^"]+"/, 'fill="none"')}/>`;
    const xs = s.points.length ? s.points.map((p) => p[0]) : [s.center?.[0] ?? 0], ys = s.points.length ? s.points.map((p) => p[1]) : [s.center?.[1] ?? 0];
    const cx = ((Math.min(...xs) + Math.max(...xs)) / 2) * width, cy = ((Math.min(...ys) + Math.max(...ys)) / 2) * height;
    return `${el}<text x="${cx}" y="${cy}" font-family="Arial" font-size="26" font-weight="bold" fill="${colour}" text-anchor="middle">${o.label.replace(/[<&]/g, "")}</text>`;
  }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body.join("")}</svg>`;
}
