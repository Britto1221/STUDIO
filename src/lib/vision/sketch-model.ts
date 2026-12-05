import { ElementShape, type Analysis, type DesignSpec, type Element, type SketchModel, type SketchProvenance, type SketchSpace } from "./schemas";
import { elementsFromLayout } from "./layout-elements";
import type { PlanLayout } from "./layout-schema";

export { SketchModel, SketchSpace, SKETCH_PROVENANCE } from "./schemas";
export type { SketchProvenance } from "./schemas";

/**
 * One reviewable description of the building drawn across all references: every space keeps the
 * outline it was drawn with (curves stay curves) and the sources it was seen in. Built
 * deterministically from the analysis; the student corrects it before it drives a prompt.
 */

export const PROVENANCE_LABELS: Record<SketchProvenance, string> = {
  confirmed: "Confirmed by you",
  observed: "Seen in the sketch",
  inferred: "Inferred",
  suggested: "Suggestion",
  unknown: "Unknown",
};

const LAYOUT_TYPES = /room|space|block|wing|hall|court|stair|step|pergola|wall|corridor|toilet|classroom|lobby|atrium|terrace|garden|zone|kitchen|bed|bath|office|studio|library|canopy|ramp|core|plaza|deck|door|window|opening|column|pillar|glazing/i;

const elementProvenance = (element: Element): SketchProvenance => {
  switch (element.provenance) {
    case "confirmed": return "confirmed";
    case "observed": case "local": return element.confidence === "low" ? "inferred" : "observed";
    case "inferred": return "inferred";
    case "suggested": return "suggested";
    case "unknown": return "unknown";
    default: return element.confidence === "high" ? "observed" : "inferred";
  }
};

/** Elements with an outline become spaces; the same id across sources is the same element. */
export function buildSketchModel(analysis: Analysis): SketchModel | null {
  const byId = new Map<string, SketchSpace>();
  for (const element of analysis.elements) {
    if (!element.shape || !LAYOUT_TYPES.test(`${element.type} ${element.label}`)) continue;
    const shape = ElementShape.safeParse(element.shape);
    if (!shape.success || !usableShape(shape.data)) continue;
    const source = element.imageIndex ?? 0;
    const existing = byId.get(element.id);
    if (existing) {
      if (existing.source !== source && !existing.alsoIn.includes(source)) {
        existing.alsoIn.push(source);
        existing.views = [...(existing.views ?? []), { source, shape: shape.data }];
      }
      continue;
    }
    byId.set(element.id, {
      id: element.id, label: element.label, type: element.type, level: element.level?.trim() || "",
      shape: shape.data, source, alsoIn: [], provenance: elementProvenance(element), note: element.evidence.slice(0, 300),
    });
  }
  if (!byId.size) return null;
  const sources = (analysis.sources ?? []).map(({ imageIndex, view, level, sameDrawingAs }) => ({ index: imageIndex, view, level, sameDrawingAs }));
  const levels = [...new Set([...byId.values()].map((space) => space.level).concat(sources.map((s) => s.level)).filter(Boolean))].slice(0, 8);
  return {
    spaces: [...byId.values()].slice(0, 120),
    sources,
    levels,
    hasScale: analysis.scale.present || analysis.visibleDimensions.length > 0,
    unresolved: [...analysis.missingInformation, ...analysis.uncertainDimensions.map((d) => `${d.label}: ${d.reason}`)].slice(0, 30),
    reviewed: false,
    ...(analysis.layouts?.length ? { layouts: analysis.layouts } : {}),
    ...(analysis.planRegistrations?.length ? { planRegistrations: analysis.planRegistrations } : {}),
  };
}

export function replaceSketchLayout(model: SketchModel, previous: PlanLayout, next: PlanLayout): SketchModel | null {
  const source = next.imageIndex;
  const generated = elementsFromLayout(previous);
  const previousIds = new Set(generated.map((element) => element.id));
  const roomShape = (shape: ElementShape | undefined) => shape?.kind === "polygon"
    ? shape.points.map(([x, y]) => `${x.toFixed(5)},${y.toFixed(5)}`).sort().join(" ")
    : undefined;
  const previousRoomByShape = new Map(generated.flatMap((element) =>
    element.shape?.kind === "polygon" ? [[roomShape(element.shape), element.id] as const] : []));
  const oldSpaces = new Map(model.spaces.filter((space) => space.source === source).map((space) => [space.id, space]));
  const retained = model.spaces.filter((space) => space.source !== source || !previousIds.has(space.id));
  const updated = elementsFromLayout(next).flatMap((element): SketchSpace[] => {
    if (!element.shape) return [];
    const oldId = element.shape.kind === "polygon" ? previousRoomByShape.get(roomShape(element.shape)) : element.id;
    const old = oldId ? oldSpaces.get(oldId) : undefined;
    return [{
      id: element.id, source, label: old?.label === generated.find((item) => item.id === oldId)?.label || !old ? element.label : old.label,
      type: element.type, shape: element.shape, provenance: old?.provenance ?? elementProvenance(element),
      level: old?.level ?? (model.sources.find((item) => item.index === source)?.level || ""),
      alsoIn: old?.alsoIn ?? [], ...(old?.views ? { views: old.views } : {}), note: element.evidence,
    }];
  });
  // Leave a confirmed room in place unless the revision still contains that same room.
  if (model.spaces.some((space) => space.source === source && previousIds.has(space.id) && space.provenance === "confirmed"
    && !updated.some((item) => item.id === space.id && roomShape(item.shape) === roomShape(space.shape)))) return null;
  const ids = new Set(retained.map((space) => space.id));
  const spaces = [...updated.filter((space) => !ids.has(space.id)), ...retained];
  const calibratedRoom = model.calibration && oldSpaces.get(model.calibration.spaceId);
  return {
    ...model, spaces, reviewed: false,
    calibration: !calibratedRoom || spaces.some((space) => space.id === calibratedRoom.id && roomShape(space.shape) === roomShape(calibratedRoom.shape))
      ? model.calibration : undefined,
    layouts: model.layouts?.map((layout) => layout.imageIndex === source ? next : layout),
  };
}

function usableShape(shape: ElementShape) {
  if (shape.kind === "circle" || shape.kind === "ellipse") return Boolean(shape.center && shape.radiusX && (shape.kind === "circle" || shape.radiusY));
  return shape.points.length >= (shape.kind === "polygon" ? 3 : 2);
}

/** Bounding box of a shape in normalised source coordinates. */
export function shapeBounds(shape: ElementShape) {
  if ((shape.kind === "circle" || shape.kind === "ellipse") && shape.center && shape.radiusX) {
    const ry = shape.kind === "circle" ? shape.radiusX : shape.radiusY ?? shape.radiusX;
    return { x0: shape.center[0] - shape.radiusX, y0: shape.center[1] - ry, x1: shape.center[0] + shape.radiusX, y1: shape.center[1] + ry };
  }
  const xs = shape.points.map(([x]) => x), ys = shape.points.map(([, y]) => y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Convert an outline to another kind at the user's request. Curves are never removed automatically. */
export function convertShape(shape: ElementShape, kind: ElementShape["kind"]): ElementShape {
  if (shape.kind === kind) return shape;
  const b = shapeBounds(shape);
  const center: [number, number] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  const rx = Math.max(0.005, (b.x1 - b.x0) / 2), ry = Math.max(0.005, (b.y1 - b.y0) / 2);
  if (kind === "circle") return { kind, points: [], center, radiusX: Math.max(rx, ry), radiusY: null };
  if (kind === "ellipse") return { kind, points: [], center, radiusX: rx, radiusY: ry };
  if (shape.kind === "circle" || shape.kind === "ellipse") {
    const n = kind === "polygon" ? 24 : 12;
    const span = kind === "polygon" ? 2 * Math.PI : Math.PI;
    const points = Array.from({ length: n }, (_, i): [number, number] => {
      const t = (i / (kind === "polygon" ? n : n - 1)) * span + (kind === "polygon" ? 0 : Math.PI);
      return [clamp01(center[0] + rx * Math.cos(t)), clamp01(center[1] + ry * Math.sin(t))];
    });
    return { kind, points, center: null, radiusX: null, radiusY: null };
  }
  return { ...shape, kind };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function position(space: SketchSpace, all: SketchSpace[]) {
  const peers = all.filter((s) => s.source === space.source && s.level === space.level);
  const boxes = peers.map((s) => shapeBounds(s.shape));
  const X0 = Math.min(...boxes.map((b) => b.x0)), X1 = Math.max(...boxes.map((b) => b.x1));
  const Y0 = Math.min(...boxes.map((b) => b.y0)), Y1 = Math.max(...boxes.map((b) => b.y1));
  const b = shapeBounds(space.shape);
  const cx = ((b.x0 + b.x1) / 2 - X0) / Math.max(1e-6, X1 - X0), cy = ((b.y0 + b.y1) / 2 - Y0) / Math.max(1e-6, Y1 - Y0);
  const col = cx < 0.36 ? "left" : cx > 0.64 ? "right" : "";
  const row = cy < 0.36 ? "top" : cy > 0.64 ? "bottom" : "";
  // Sketch-relative: compass directions are not known unless the drawing shows north.
  return row || col ? `${[row, col].filter(Boolean).join("-")} of the sketch` : "centre of the sketch";
}

function isRectangle(points: [number, number][]) {
  if (points.length !== 4) return false;
  return points.every((p, i) => {
    const a = points[(i + 3) % 4], c = points[(i + 1) % 4];
    const u = [a[0] - p[0], a[1] - p[1]], v = [c[0] - p[0], c[1] - p[1]];
    const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1);
    return Math.abs(cos) < 0.17;
  });
}

export function describeShape(shape: ElementShape) {
  switch (shape.kind) {
    case "circle": return "circular";
    case "ellipse": return "oval";
    case "arc": return "curved";
    case "polyline": return "following the drawn line";
    case "polygon": return isRectangle(shape.points) ? "rectangular" : `${shape.points.length}-sided`;
  }
}

/**
 * Prompt constraints from the reviewed model. Only what the sketch shows or the student confirmed
 * becomes a requirement; inferred and suggested items are listed as open questions instead.
 */
export function sketchConstraints(model: SketchModel): { preserve: { text: string; elementId: string }[]; notes: string[] } {
  const firm = model.spaces.filter((s) => s.provenance === "confirmed" || s.provenance === "observed");
  const preserve = firm.map((space) => {
    const where = position(space, model.spaces);
    const level = space.level ? ` on the ${space.level}` : "";
    const name = space.label;
    let text: string;
    const text0 = `${space.type} ${name}`;
    if (/(door|window|glazing|opening)/i.test(space.type)) text = `Keep the ${name.toLowerCase()}${level} where it is drawn, at the ${where}`;
    else if (/column|pillar/i.test(text0)) text = `Keep the ${name}${level} as drawn at the ${where}`;
    else if (/pergola/i.test(text0)) text = `Keep the ${name}${level} as an open pergola of beams on posts, ${describeShape(space.shape)} as drawn, at the ${where}; do not enclose it`;
    else if (/stair/i.test(`${space.type} ${name}`) && (space.shape.kind === "arc" || space.shape.kind === "polyline" || space.shape.kind === "circle" || space.shape.kind === "ellipse"))
      text = `Keep the ${name}${level} curved, following the arc drawn at the ${where}; do not straighten it`;
    else if (space.shape.kind === "circle" || space.shape.kind === "ellipse" || space.shape.kind === "arc")
      text = `Keep the ${name}${level} ${describeShape(space.shape)} in plan at the ${where}; do not square off or straighten its curved walls`;
    else if (/stair/i.test(text0)) text = `Keep the ${name}${level} where drawn at the ${where}`;
    else text = `Keep the ${name}${level} ${describeShape(space.shape)} footprint as drawn at the ${where}`;
    return { text, elementId: space.id };
  });
  const notes: string[] = [];
  if (model.levels.length > 1) notes.push(`The sketches show ${model.levels.length} levels: ${model.levels.join(", ")}.`);
  const known = model.calibration && model.spaces.find((s) => s.id === model.calibration!.spaceId);
  if (known) notes.push(`The ${known.label} is ${model.calibration!.metres} m along its ${model.calibration!.axis}er side; other sizes follow the sketch's proportions.`);
  else if (!model.hasScale) notes.push("No scale or dimension is given: keep the sketch's proportions and do not invent measurements.");
  const flights = model.spaces.some((s) => /stair/i.test(`${s.type} ${s.label}`) && !/block|core/i.test(s.label));
  if (flights && model.levels.length < 2) notes.push("Stairs are drawn, so there is an upper floor the sketches do not show: keep its extent to the drawn plan and do not invent its layout.");
  const open = model.spaces.filter((s) => s.provenance === "inferred" || s.provenance === "suggested").map((s) => s.label);
  if (open.length) notes.push(`Interpretation not yet confirmed: ${open.slice(0, 10).join(", ")}.`.slice(0, 200));
  return { preserve: preserve.map((item) => ({ ...item, text: item.text.slice(0, 300) })), notes };
}

/** Adds the sketch model's outlines to a design spec without displacing what is already protected. */
export function applySketchModel(spec: DesignSpec, model: SketchModel | undefined): DesignSpec {
  if (!model?.spaces.length) return spec;
  const { preserve, notes } = sketchConstraints(model);
  const taken = new Set(spec.preserve.map((item) => item.elementId).filter(Boolean));
  return {
    ...spec,
    preserve: [...spec.preserve, ...preserve.filter((item) => !taken.has(item.elementId))].slice(0, 40),
    structuralReferences: [...notes, ...(spec.structuralReferences ?? [])].slice(0, 4),
  };
}

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A clean vector redraw of one source's spaces, sized to that source's aspect ratio. */
export function sketchSvg(model: SketchModel, source: number, aspect: number, { width = 1200 } = {}) {
  const W = width, H = Math.round(width / Math.max(0.2, aspect));
  const px = ([x, y]: [number, number]) => `${(x * W).toFixed(1)},${(y * H).toFixed(1)}`;
  const shapes = model.spaces.filter((s) => s.source === source).map((space) => {
    const { shape } = space;
    const dashed = space.provenance === "inferred" || space.provenance === "suggested" || space.provenance === "unknown" ? ` stroke-dasharray="10 8"` : "";
    const style = `fill="none" stroke="#22211e" stroke-width="3"${dashed}`;
    let body: string;
    if ((shape.kind === "circle" || shape.kind === "ellipse") && shape.center && shape.radiusX) {
      const rx = shape.radiusX * W, ry = (shape.kind === "circle" ? shape.radiusX * W : (shape.radiusY ?? shape.radiusX) * H);
      body = `<ellipse cx="${(shape.center[0] * W).toFixed(1)}" cy="${(shape.center[1] * H).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" ${style}/>`;
    } else if (shape.kind === "polygon") body = `<polygon points="${shape.points.map(px).join(" ")}" ${style}/>`;
    else body = `<polyline points="${shape.points.map(px).join(" ")}" ${style}/>`;
    const b = shapeBounds(shape);
    const label = `<text x="${(((b.x0 + b.x1) / 2) * W).toFixed(1)}" y="${(((b.y0 + b.y1) / 2) * H).toFixed(1)}" font-family="Helvetica, Arial, sans-serif" font-size="${Math.round(W / 60)}" text-anchor="middle" fill="#22211e">${escape(space.label)}</text>`;
    return `<g data-id="${escape(space.id)}">${body}${label}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#ffffff"/>${shapes.join("")}</svg>`;
}
