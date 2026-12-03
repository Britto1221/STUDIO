import type { Annotation, ElementIntent, Transform } from "@/lib/vision/schemas";
import { canvasToBlob, isGeometric, makeCanvas, mapPoints, outputSize, type Pt } from "./ops";

export type MaskIntent = ElementIntent | "all";

export const INTENT_COLOURS: Record<ElementIntent, string> = {
  preserve: "#4f5d43", // olive (accent)
  modify: "#a24e36", // terracotta (clay)
  unspecified: "#8a8578", // grey (ink-faint)
};
export const INTENT_LABELS: Record<ElementIntent, string> = {
  preserve: "Preserve",
  modify: "Modify",
  unspecified: "Unspecified",
};

/** Outline of an annotation in normalised coords. A rect is the bounding box of its points. */
export function annotationPolygon(a: Pick<Annotation, "shape" | "points">): Pt[] {
  if (a.shape === "polygon") return a.points as Pt[];
  const xs = a.points.map((p) => p[0]), ys = a.points.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

/**
 * Re-register annotations with an image produced by `transforms` (rotate/crop/perspective move
 * pixels). Results are polygons, clamped to [0,1].
 */
export function mapAnnotations(annotations: Annotation[], transforms: Transform[], srcW: number, srcH: number): Annotation[] {
  const geometric = transforms.filter(isGeometric);
  if (!geometric.length) return annotations;
  const unitSquare: Pt[] = [[0, 0], [1, 0], [1, 1], [0, 1]];
  let width = srcW, height = srcH;
  let mapped = annotations.map((annotation) => ({
    ...annotation, shape: "polygon" as const, points: annotationPolygon(annotation),
  }));
  for (const transform of geometric) {
    mapped = mapped.flatMap((annotation) => {
      const input = transform.op === "perspective" ? clipPolygon(annotation.points, transform.corners) : annotation.points;
      const output = mapPoints(input, [transform], width, height);
      const points = clipPolygon(output, unitSquare);
      const area = points.reduce((total, [x, y], i) => {
        const [nextX, nextY] = points[(i + 1) % points.length];
        return total + x * nextY - y * nextX;
      }, 0);
      return points.length >= 3 && Number.isFinite(area) && Math.abs(area) > 1e-9 ? [{ ...annotation, points }] : [];
    });
    ({ width, height } = outputSize([transform], width, height));
  }
  return mapped;
}

function clipPolygon(points: Pt[], boundary: Pt[]): Pt[] {
  let output = points;
  for (let edge = 0; edge < boundary.length && output.length; edge++) {
    const [x, y] = boundary[edge];
    const [nx, ny] = boundary[(edge + 1) % boundary.length];
    const distance = ([px, py]: Pt) => (nx - x) * (py - y) - (ny - y) * (px - x);
    const clipped: Pt[] = [];
    for (let i = 0; i < output.length; i++) {
      const last = output[(i + output.length - 1) % output.length];
      const point = output[i];
      const a = distance(last), b = distance(point);
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
        const t = a / (a - b);
        clipped.push([last[0] + (point[0] - last[0]) * t, last[1] + (point[1] - last[1]) * t]);
      }
      if (b >= 0) clipped.push(point);
    }
    output = clipped;
  }
  return output;
}

/** Even-odd scanline fill at pixel centres. Sets 1 in `out` (w*h) for covered pixels. */
export function rasterizePolygon(points: Pt[], w: number, h: number, out: Uint8Array = new Uint8Array(w * h)): Uint8Array {
  const P = points.map(([x, y]) => [x * w, y * h]);
  const xs: number[] = [];
  for (let y = 0; y < h; y++) {
    const yc = y + 0.5;
    xs.length = 0;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [x1, y1] = P[j], [x2, y2] = P[i];
      if ((y1 <= yc && yc < y2) || (y2 <= yc && yc < y1)) xs.push(x1 + ((yc - y1) / (y2 - y1)) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const from = Math.max(0, Math.ceil(xs[k] - 0.5));
      const to = Math.min(w, Math.ceil(xs[k + 1] - 0.5));
      for (let x = from; x < to; x++) out[y * w + x] = 1;
    }
  }
  return out;
}

/** Union coverage of annotations with the given intent ('all' = every annotation). */
export function maskCoverage(annotations: Annotation[], w: number, h: number, intent: MaskIntent): Uint8Array {
  const out = new Uint8Array(w * h);
  for (const a of annotations) if (intent === "all" || a.intent === intent) rasterizePolygon(annotationPolygon(a), w, h, out);
  return out;
}

/** Transparent PNG with opaque white where the selected regions are. Hidden only affects the editor view. */
export async function renderMask(annotations: Annotation[], width: number, height: number, intent: MaskIntent): Promise<Blob> {
  const cov = maskCoverage(annotations, width, height, intent);
  const protectedPixels = intent === "modify" ? maskCoverage(annotations, width, height, "preserve") : null;
  const img = new ImageData(width, height);
  for (let p = 0; p < cov.length; p++) if (cov[p] && !protectedPixels?.[p]) img.data.fill(255, p * 4, p * 4 + 4);
  const canvas = makeCanvas(width, height);
  canvas.getContext("2d")!.putImageData(img, 0, 0);
  return canvasToBlob(canvas);
}

function tracePath(ctx: CanvasRenderingContext2D, pts: Pt[], w: number, h: number) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
  ctx.closePath();
}

/** Colour-coded intent map on transparent: preserve olive, modify terracotta, unspecified grey hatch. */
export async function renderConstraintMap(annotations: Annotation[], width: number, height: number): Promise<Blob> {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  const unit = Math.max(8, Math.round(Math.max(width, height) / 120));
  const tile = makeCanvas(unit, unit);
  const t = tile.getContext("2d")!;
  t.fillStyle = "rgba(138,133,120,0.25)";
  t.fillRect(0, 0, unit, unit);
  t.strokeStyle = "rgba(138,133,120,0.9)";
  t.lineWidth = Math.max(1, unit / 6);
  t.beginPath();
  t.moveTo(0, unit);
  t.lineTo(unit, 0);
  t.stroke();
  const hatch = ctx.createPattern(tile, "repeat")!;
  const order: ElementIntent[] = ["unspecified", "modify", "preserve"];
  for (const intent of order)
    for (const a of annotations.filter((x) => x.intent === intent)) {
      tracePath(ctx, annotationPolygon(a), width, height);
      ctx.fillStyle = intent === "unspecified" ? hatch : INTENT_COLOURS[intent] + "b3"; // ~70% alpha
      ctx.fill();
      ctx.strokeStyle = INTENT_COLOURS[intent];
      ctx.lineWidth = Math.max(2, Math.round(Math.max(width, height) / 600));
      ctx.stroke();
    }
  return canvasToBlob(canvas);
}

export function formatDimension(d: NonNullable<Annotation["dimension"]>) {
  const digits = d.unit === "mm" ? 0 : d.unit === "cm" ? 1 : 2;
  return `${d.value.toFixed(digits)} ${d.unit}`;
}

/** Draw labelled outlines + dimension callouts (white halo for legibility) onto ctx at w x h. */
export function drawAnnotationOverlay(ctx: CanvasRenderingContext2D, annotations: Annotation[], w: number, h: number) {
  const lw = Math.max(2, Math.round(Math.max(w, h) / 600));
  const fs = Math.max(13, Math.round(Math.max(w, h) / 70));
  ctx.lineJoin = "round";
  for (const a of annotations) {
    const pts = annotationPolygon(a);
    const colour = INTENT_COLOURS[a.intent];
    tracePath(ctx, pts, w, h);
    ctx.setLineDash(a.intent === "unspecified" ? [lw * 4, lw * 3] : []);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = lw * 2.5;
    ctx.stroke();
    ctx.strokeStyle = colour;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.setLineDash([]);

    const lines = [`${a.label || "Untitled"} · ${INTENT_LABELS[a.intent]}`];
    if (a.dimension) lines.push(formatDimension(a.dimension));
    const minY = Math.min(...pts.map((p) => p[1])) * h;
    const cx = (pts.reduce((s, p) => s + p[0], 0) / pts.length) * w;
    let y = minY - fs * 0.4 - (lines.length - 1) * fs * 1.2;
    if (y < fs) y = Math.max(...pts.map((p) => p[1])) * h + fs * 1.2; // no room above: put below
    lines.forEach((text, i) => {
      ctx.font = `${i === 0 ? 600 : 700} ${fs}px ui-sans-serif, system-ui, sans-serif`;
      const tw = ctx.measureText(text).width;
      const x = Math.min(Math.max(cx - tw / 2, 4), w - tw - 4);
      const ty = Math.min(y + i * fs * 1.2, h - 4);
      ctx.lineWidth = Math.max(3, fs / 4);
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.strokeText(text, x, ty);
      ctx.fillStyle = i === 0 ? colour : "#22211e";
      ctx.fillText(text, x, ty);
    });
  }
}

/** Base image with labelled outlines and dimension callouts, as PNG. */
export async function renderAnnotated(
  base: CanvasImageSource,
  annotations: Annotation[],
  dims: { width: number; height: number },
): Promise<Blob> {
  const canvas = makeCanvas(dims.width, dims.height);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(base, 0, 0, dims.width, dims.height);
  drawAnnotationOverlay(ctx, annotations, dims.width, dims.height);
  return canvasToBlob(canvas);
}
