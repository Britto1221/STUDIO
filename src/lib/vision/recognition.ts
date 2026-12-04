import { z } from "zod";
import { type ElementShape, type Region } from "./schemas";

// Deterministic half of the multipass recognition. Gemini produces raw, unvalidated proposals through
// the passes defined here; this module checks every region and outline, records each correction,
// removes duplicates across tiles and enforces the call budget. Nothing in here calls a model, so the
// whole pipeline can be tested with recorded responses.

export const RECOG_KINDS = [
  "classroom", "toilet", "art_room", "staff_room", "stair", "corridor", "circulation",
  "block", "pergola", "column", "glazing", "door", "window", "room", "other",
] as const;
export type RecogKind = (typeof RECOG_KINDS)[number];

export const RawRegion = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
export type RawRegion = z.infer<typeof RawRegion>;

// Pass A: what kind of drawing and building this is. Small on purpose.
export const UnderstandingSchema = z.object({
  typology: z.string().max(120),
  referenceType: z.enum(["plan", "elevation", "section", "perspective", "sketch", "photo", "unknown"]),
  levels: z.array(z.string().max(60)).max(6),
  /** Every written label occurrence, repeats included: "classroom" written six times is six entries. */
  handwrittenAnnotations: z.array(z.string().max(80)).max(60),
  configuration: z.string().max(400),
  curvedElements: z.array(z.string().max(120)).max(10),
});
export type Understanding = z.infer<typeof UnderstandingSchema>;

// Pass B: every visible architectural element as its own item. Repeated rooms are repeated items.
export const InventorySchema = z.object({
  items: z.array(z.object({
    label: z.string().max(120),
    kind: z.enum(RECOG_KINDS),
    labelSource: z.enum(["written", "inferred"]),
    level: z.string().max(60).nullable(),
    region: RawRegion,
  })).max(60),
});
export type InventoryRaw = z.infer<typeof InventorySchema>;

// Pass C: outlines for the items already inventoried, by id.
export const ShapesSchema = z.object({
  shapes: z.array(z.object({
    id: z.string().max(40),
    kind: z.enum(["polygon", "polyline", "arc"]),
    points: z.array(z.object({ x: z.number(), y: z.number() })).max(48),
  })).max(60),
});
export type ShapesRaw = z.infer<typeof ShapesSchema>;

// Pass D: elements visible in the drawing that the inventory did not list.
export const CoverageSchema = z.object({
  missing: z.array(z.object({
    label: z.string().max(120),
    kind: z.enum(RECOG_KINDS),
    region: RawRegion,
    reason: z.string().max(200),
  })).max(20),
});
export type CoverageRaw = z.infer<typeof CoverageSchema>;

export type Size = { width: number; height: number };
export type Correction = {
  kind: "pixel_rescaled" | "clamped" | "rejected_region" | "rejected_shape" | "rejected_item" | "duplicate_merged"
    | "pass_failed" | "budget_stop" | "tile_added";
  pass: string;
  detail: string;
};

const TOLERANCE = 0.02;
const CLAMP_REPORT = 0.01;
const MIN_SIDE = 0.01;
const PIXEL_SCALE_HINT = 1.5;
const MIN_POLYGON_AREA = 0.0005;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/**
 * Converts one raw region to normalised image coordinates. Pixel coordinates are rescaled when they
 * clearly exceed the unit range and fit the image; overshoot of a few percent is clamped and reported;
 * regions outside the image or too thin to be an element are rejected.
 */
export function normaliseRegion(raw: RawRegion, size: Size, log: Correction[], pass: string): Region | null {
  const values = [raw.x, raw.y, raw.w, raw.h];
  if (!values.every(Number.isFinite) || raw.w <= 0 || raw.h <= 0) {
    log.push({ kind: "rejected_region", pass, detail: "non-finite or non-positive size" });
    return null;
  }
  let box: RawRegion = raw;
  if (Math.max(...values) > PIXEL_SCALE_HINT) {
    const fits = raw.x >= -TOLERANCE * size.width && raw.y >= -TOLERANCE * size.height
      && raw.x + raw.w <= size.width * (1 + TOLERANCE) && raw.y + raw.h <= size.height * (1 + TOLERANCE);
    if (!fits) {
      log.push({ kind: "rejected_region", pass, detail: `pixel region ${values.map(Math.round).join(",")} outside ${size.width}x${size.height}` });
      return null;
    }
    box = { x: raw.x / size.width, y: raw.y / size.height, w: raw.w / size.width, h: raw.h / size.height };
    log.push({ kind: "pixel_rescaled", pass, detail: `pixel region rescaled to ${size.width}x${size.height}` });
  }
  const overshoot = Math.max(-box.x, -box.y, box.x + box.w - 1, box.y + box.h - 1);
  if (overshoot > TOLERANCE * 2) {
    log.push({ kind: "rejected_region", pass, detail: "region extends well outside the image" });
    return null;
  }
  const x0 = clamp01(box.x), y0 = clamp01(box.y), x1 = clamp01(box.x + box.w), y1 = clamp01(box.y + box.h);
  const moved = Math.max(Math.abs(x0 - box.x), Math.abs(y0 - box.y), Math.abs(x1 - (box.x + box.w)), Math.abs(y1 - (box.y + box.h)));
  if (moved > CLAMP_REPORT) log.push({ kind: "clamped", pass, detail: `region clamped by ${(moved * 100).toFixed(1)}%` });
  const w = x1 - x0, h = y1 - y0;
  if (w < MIN_SIDE || h < MIN_SIDE) {
    log.push({ kind: "rejected_region", pass, detail: "region too thin to be an element" });
    return null;
  }
  return { x: x0, y: y0, w, h };
}

function segmentsCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]) {
  const orient = (p: [number, number], q: [number, number], r: [number, number]) =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const o1 = orient(a, b, c), o2 = orient(a, b, d), o3 = orient(c, d, a), o4 = orient(c, d, b);
  return o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0;
}

/** Validates one raw outline. Degenerate or self-intersecting polygons are rejected, not repaired. */
export function normaliseShape(
  raw: ShapesRaw["shapes"][number], size: Size, log: Correction[], pass: string,
): ElementShape | null {
  if (raw.points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    log.push({ kind: "rejected_shape", pass, detail: `${raw.id}: non-finite point` });
    return null;
  }
  const pixels = raw.points.some((p) => Math.max(p.x, p.y) > PIXEL_SCALE_HINT);
  const points = raw.points.map((p): [number, number] => {
    const x = pixels ? p.x / size.width : p.x;
    const y = pixels ? p.y / size.height : p.y;
    return [clamp01(x), clamp01(y)];
  });
  if (pixels) log.push({ kind: "pixel_rescaled", pass, detail: `${raw.id}: outline rescaled from pixels` });
  const minimum = raw.kind === "polygon" ? 3 : 2;
  if (points.length < minimum) {
    log.push({ kind: "rejected_shape", pass, detail: `${raw.id}: ${points.length} points, needs ${minimum}` });
    return null;
  }
  if (raw.kind === "polygon") {
    let area = 0;
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      area += x1 * y2 - x2 * y1;
    }
    if (Math.abs(area) / 2 < MIN_POLYGON_AREA) {
      log.push({ kind: "rejected_shape", pass, detail: `${raw.id}: polygon area too small` });
      return null;
    }
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 2; j < points.length; j++) {
        if (i === 0 && j === points.length - 1) continue;
        if (segmentsCross(points[i], points[(i + 1) % points.length], points[j], points[(j + 1) % points.length])) {
          log.push({ kind: "rejected_shape", pass, detail: `${raw.id}: polygon crosses itself` });
          return null;
        }
      }
    }
  } else {
    const length = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
    if (length < MIN_SIDE) {
      log.push({ kind: "rejected_shape", pass, detail: `${raw.id}: outline too short` });
      return null;
    }
  }
  return { kind: raw.kind, points, center: null, radiusX: null, radiusY: null };
}

export function iou(a: Region, b: Region) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = x * y;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

export type Rect = { x: number; y: number; w: number; h: number };

/** Overlapping tiles covering the image; overlap is a fraction of a tile's side. */
export function tileRects(columns: number, rows: number, overlap: number): Rect[] {
  const w = Math.min(1, (1 + overlap) / columns);
  const h = Math.min(1, (1 + overlap) / rows);
  const tiles: Rect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      tiles.push({
        x: columns === 1 ? 0 : (c * (1 - w)) / (columns - 1),
        y: rows === 1 ? 0 : (r * (1 - h)) / (rows - 1),
        w, h,
      });
    }
  }
  return tiles;
}

/** Maps a region measured inside a tile back to whole-image coordinates. */
export function mapFromTile(region: Region, tile: Rect): Region {
  return { x: tile.x + region.x * tile.w, y: tile.y + region.y * tile.h, w: region.w * tile.w, h: region.h * tile.h };
}

export type Item = {
  label: string;
  kind: RecogKind;
  labelSource: "written" | "inferred";
  level: string | null;
  region: Region;
  source: "inventory" | "tile" | "coverage";
  tile: number | null;
  shape: ElementShape | null;
};

// Boxes from different passes disagree by several percent of the drawing, so an element is the same
// element when its boxes overlap at all, or when its centres are close. Rooms of one kind sit further
// apart than this in every drawing measured.
const SAME_IOU = 0.2;
const SAME_CENTRE = 0.1;

const centre = (r: Region) => [r.x + r.w / 2, r.y + r.h / 2] as const;

/** Adds an item unless it is the same element already held (same kind, overlapping or nearly co-located). */
export function addItem(items: Item[], candidate: Item, log: Correction[], pass: string) {
  const [cx, cy] = centre(candidate.region);
  const same = items.find((existing) => {
    if (existing.kind !== candidate.kind) return false;
    const [ex, ey] = centre(existing.region);
    return iou(existing.region, candidate.region) >= SAME_IOU || Math.hypot(ex - cx, ey - cy) <= SAME_CENTRE;
  });
  if (same) {
    if (same.labelSource === "inferred" && candidate.labelSource === "written") {
      same.label = candidate.label;
      same.labelSource = "written";
    }
    log.push({ kind: "duplicate_merged", pass, detail: `${candidate.label} overlaps ${same.label}` });
    return false;
  }
  items.push(candidate);
  return true;
}

/** Stable, unique element ids: kind plus its running number, e.g. classroom-3. */
export function assignIds(items: Item[]) {
  const counts = new Map<string, number>();
  return items.map((item) => {
    const n = (counts.get(item.kind) ?? 0) + 1;
    counts.set(item.kind, n);
    return { ...item, id: `${item.kind.replace(/_/g, "-")}-${n}` };
  });
}

const ANNOTATION_KINDS: [RegExp, RecogKind][] = [
  [/class/i, "classroom"], [/toilet|wc|bath/i, "toilet"], [/art/i, "art_room"], [/staff/i, "staff_room"],
  [/stair/i, "stair"], [/pergola/i, "pergola"], [/column|pillar/i, "column"], [/corridor|hall/i, "corridor"],
];

/** The element kind a written label names, or null when it names none this pipeline counts. */
export function kindOfLabel(text: string): RecogKind | null {
  return ANNOTATION_KINDS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/** Kinds the handwritten labels name more often than the inventory lists them. A label count is a deterministic check, not the model's own judgement. */
export function labelledShortfall(understanding: Understanding | null, items: Pick<Item, "kind">[]): RecogKind[] {
  if (!understanding) return [];
  const written = new Map<RecogKind, number>();
  for (const text of understanding.handwrittenAnnotations) {
    const match = ANNOTATION_KINDS.find(([pattern]) => pattern.test(text));
    if (match) written.set(match[1], (written.get(match[1]) ?? 0) + 1);
  }
  const listed = new Map<RecogKind, number>();
  for (const item of items) listed.set(item.kind, (listed.get(item.kind) ?? 0) + 1);
  return [...written].filter(([kind, count]) => count > (listed.get(kind) ?? 0)).map(([kind]) => kind);
}

export type PassRequest =
  | { pass: "understand" }
  | { pass: "inventory"; tile: Rect | null; hints: Understanding | null }
  | { pass: "coverage"; known: { label: string; kind: RecogKind }[]; hints: Understanding | null }
  | { pass: "shapes"; items: { id: string; label: string; kind: RecogKind; region: Region }[] };

/** Performs one model pass and returns its parsed JSON. It may throw; the orchestrator records and continues. */
export type PassRunner = (request: PassRequest) => Promise<unknown>;

export type RecognitionOptions = {
  size: Size;
  run: PassRunner;
  maxCalls: number;
  maxTiles: number;
  tileGrid?: [number, number];
  tileOverlap?: number;
  maxShapeItems?: number;
  /** Calls kept back for the outline pass, so tiles can never starve it. */
  reserveCalls?: number;
  /**
   * Skips the per-reference understanding pass. Used on a tight allowance for a supplementary reference, whose
   * classification already comes from the header and the joint pass.
   */
  skipUnderstand?: boolean;
};

export type RecognisedElement = Item & { id: string };

export type RecognitionResult = {
  understanding: Understanding | null;
  elements: RecognisedElement[];
  corrections: Correction[];
  limitations: string[];
  calls: number;
  tiles: number;
};

/**
 * Runs the passes in order: understanding, inventory, coverage, tiles when coverage or the inventory
 * finds gaps, then outlines. Every pass counts against the call budget.
 */
export async function recognise(options: RecognitionOptions): Promise<RecognitionResult> {
  const corrections: Correction[] = [];
  const limitations: string[] = [];
  let calls = 0;
  const spend = (pass: string): boolean => {
    if (calls >= options.maxCalls) {
      corrections.push({ kind: "budget_stop", pass, detail: `call budget of ${options.maxCalls} reached` });
      limitations.push(`Recognition stopped at the ${options.maxCalls}-call budget before the ${pass} pass.`);
      return false;
    }
    calls++;
    return true;
  };
  const attempt = async <T>(pass: string, schema: z.ZodType<T>, request: PassRequest): Promise<T | null> => {
    if (!spend(pass)) return null;
    try {
      const raw = await options.run(request);
      const parsed = schema.safeParse(raw);
      if (!parsed.success) {
        corrections.push({ kind: "pass_failed", pass, detail: `${parsed.error.issues[0]?.path.join(".") || "root"} did not match the schema` });
        return null;
      }
      return parsed.data;
    } catch (error) {
      corrections.push({ kind: "pass_failed", pass, detail: String((error as Error)?.message ?? error).slice(0, 160) });
      return null;
    }
  };

  const understanding = options.skipUnderstand ? null : await attempt("understand", UnderstandingSchema, { pass: "understand" });
  if (!understanding && !options.skipUnderstand) limitations.push("The drawing could not be characterised; recognition continued without it.");

  const items: Item[] = [];
  const addInventory = (raw: InventoryRaw, source: Item["source"], tile: number | null, tileRect: Rect | null, pass: string) => {
    for (const entry of raw.items) {
      // Tile results are normalised to their crop, so validate them against the crop's pixel size.
      const frame = tileRect ? { width: tileRect.w * options.size.width, height: tileRect.h * options.size.height } : options.size;
      let region = normaliseRegion(entry.region, frame, corrections, pass);
      if (!region) {
        corrections.push({ kind: "rejected_item", pass, detail: `${entry.label} dropped: no usable region` });
        continue;
      }
      if (tileRect) region = mapFromTile(region, tileRect);
      addItem(items, {
        label: entry.label, kind: entry.kind, labelSource: entry.labelSource, level: entry.level,
        region, source, tile, shape: null,
      }, corrections, pass);
    }
  };

  const inventory = await attempt("inventory", InventorySchema, { pass: "inventory", tile: null, hints: understanding });
  if (inventory) addInventory(inventory, "inventory", null, null, "inventory");

  // Early stop: on a tight allowance the coverage pass gives way to the outline pass.
  const coverageFits = !options.reserveCalls || options.maxCalls - calls > options.reserveCalls;
  if (!coverageFits) corrections.push({ kind: "budget_stop", pass: "coverage", detail: "coverage skipped to keep the outline pass" });
  const coverage = coverageFits ? await attempt("coverage", CoverageSchema, {
    pass: "coverage",
    known: items.map((item) => ({ label: item.label, kind: item.kind })),
    hints: understanding,
  }) : null;
  const missing = coverage?.missing ?? [];
  for (const entry of missing) {
    const region = normaliseRegion(entry.region, options.size, corrections, "coverage");
    if (!region) continue;
    addItem(items, {
      label: entry.label, kind: entry.kind, labelSource: "inferred", level: null, region,
      source: "coverage", tile: null, shape: null,
    }, corrections, "coverage");
  }

  // Tiles are only worth their calls when the whole-image passes left gaps.
  const shortfall = labelledShortfall(understanding, items);
  if (shortfall.length) corrections.push({ kind: "tile_added", pass: "label-check", detail: `labels name more of ${shortfall.join(", ")} than the inventory lists` });
  const gapsFound = missing.length > 0 || items.length === 0 || shortfall.length > 0;
  let tilesUsed = 0;
  if (gapsFound && options.maxTiles > 0) {
    const [columns, rows] = options.tileGrid ?? [2, 2];
    const rects = tileRects(columns, rows, options.tileOverlap ?? 0.25).slice(0, options.maxTiles);
    for (const [index, rect] of rects.entries()) {
      if (calls + (options.reserveCalls ?? 0) >= options.maxCalls) {
        corrections.push({ kind: "budget_stop", pass: `tile-${index + 1}`, detail: "tiles stopped to keep the outline pass" });
        break;
      }
      const tileInventory = await attempt(`tile-${index + 1}`, InventorySchema, {
        pass: "inventory", tile: rect, hints: understanding,
      });
      if (!tileInventory) continue;
      tilesUsed++;
      corrections.push({ kind: "tile_added", pass: `tile-${index + 1}`, detail: `tile ${index + 1} read` });
      addInventory(tileInventory, "tile", index, rect, `tile-${index + 1}`);
    }
  }

  const capped = items.slice(0, options.maxShapeItems ?? 40);
  if (items.length > capped.length) limitations.push(`${items.length - capped.length} elements have no outline: the shape pass covers ${capped.length}.`);
  const withIds = assignIds(items);
  const shapes = capped.length
    ? await attempt("shapes", ShapesSchema, {
      pass: "shapes",
      items: withIds.slice(0, capped.length).map((item) => ({ id: item.id, label: item.label, kind: item.kind, region: item.region })),
    })
    : null;
  if (shapes) {
    const byId = new Map(shapes.shapes.map((shape) => [shape.id, shape]));
    for (const item of withIds) {
      const raw = byId.get(item.id);
      if (!raw) continue;
      item.shape = normaliseShape({ ...raw, id: item.id }, options.size, corrections, "shapes");
    }
  }

  return {
    understanding: understanding ?? null,
    elements: withIds,
    corrections,
    limitations: [...new Set(limitations)],
    calls,
    tiles: tilesUsed,
  };
}

type Referencing = { elementId: string | null };
type Attachable<E extends { id: string }> = {
  elements: E[];
  requestedChanges: Referencing[];
  visibleDimensions: Referencing[];
  uncertainDimensions: Referencing[];
};

/**
 * Puts the recognised elements in place of the single-call elements. The single call's element ids are
 * gone, so every reference to them is cleared rather than left pointing at nothing.
 */
export function attachRecognisedElements<E extends { id: string }, A extends Attachable<E>>(analysis: A, elements: E[]): A {
  const ids = new Set(elements.map((element) => element.id));
  const keep = <R extends Referencing>(item: R): R => ({ ...item, elementId: item.elementId && ids.has(item.elementId) ? item.elementId : null });
  return {
    ...analysis,
    elements,
    requestedChanges: analysis.requestedChanges.map(keep),
    visibleDimensions: analysis.visibleDimensions.map(keep),
    uncertainDimensions: analysis.uncertainDimensions.map(keep),
  };
}
