import "server-only";
import sharp from "sharp";
import { z } from "zod";
import {
  RECOG_KINDS, UnderstandingSchema, recognise, type PassRequest, type PassRunner, type Rect,
  type RecognitionResult, type Size,
} from "@/lib/vision/recognition";
import type { Element } from "@/lib/vision/schemas";

// Gemini side of the multipass recognition. Each pass asks one focused question with a small response
// schema. Locations come back as boxes and outlines on a 0 to 1000 grid, the convention Gemini's
// object-detection answers use: in a measurement on the school photos, asking for {x, y, w, h} in the
// same response as the item list made the model return placeholder regions (1, 1, 0, 0) for almost
// every element. The deterministic module in ../vision/recognition validates and corrects everything.

export type PassImage = { label: string; bytes: Buffer };

export type PassCall = {
  system: string;
  prompt: string;
  schema: z.ZodType;
  images: PassImage[];
};

export type ModelCall = (args: PassCall) => Promise<unknown>;

export type Source = { bytes: Buffer; size: Size };

// Calls per analysis, the whole-analysis header included: header, understanding, inventory, coverage,
// up to four tiles and one outline pass is 9.
export const RECOGNITION_BUDGET = { maxCalls: 10, maxTiles: 4, tileGrid: [2, 2] as [number, number], tileOverlap: 0.25 };

const SYSTEM = "You read architectural drawings and notebook sketches for an architecture student. Report only what is visible, never invent measurements, and output JSON only.";
const KIND_LIST = RECOG_KINDS.join(", ");
const GRID = 1000;

// Response shapes Gemini is asked for. They are converted to the normalised shapes the pure module reads.
const Box = z.array(z.number()).max(4);
const WireItem = z.object({
  label: z.string().max(120),
  kind: z.enum(RECOG_KINDS),
  labelSource: z.enum(["written", "inferred"]),
  level: z.string().max(60).nullable(),
  box_2d: Box,
});
const WireInventory = z.object({ items: z.array(WireItem).max(60) });
const WireCoverage = z.object({
  missing: z.array(z.object({
    label: z.string().max(120), kind: z.enum(RECOG_KINDS), box_2d: Box, reason: z.string().max(200),
  })).max(20),
});
const WireShapes = z.object({
  shapes: z.array(z.object({
    id: z.string().max(40),
    kind: z.enum(["polygon", "polyline", "arc"]),
    points: z.array(z.object({ x: z.number(), y: z.number() })).max(40),
  })).max(60),
});

function fmt(rect: Rect) {
  return `x=${rect.x.toFixed(3)}, y=${rect.y.toFixed(3)}, w=${rect.w.toFixed(3)}, h=${rect.h.toFixed(3)}`;
}

/** [ymin, xmin, ymax, xmax] on the 0 to 1000 grid to {x, y, w, h} in 0 to 1. Anything else is non-finite, so it is rejected. */
function boxToRegion(box: number[]) {
  if (box.length !== 4 || !box.every(Number.isFinite)) return { x: Number.NaN, y: Number.NaN, w: 0, h: 0 };
  const [yMin, xMin, yMax, xMax] = box.map((value) => value / GRID);
  return { x: xMin, y: yMin, w: xMax - xMin, h: yMax - yMin };
}

export async function cropTo(source: Source, rect: Rect): Promise<Buffer> {
  const left = Math.max(0, Math.round(rect.x * source.size.width));
  const top = Math.max(0, Math.round(rect.y * source.size.height));
  const width = Math.min(source.size.width - left, Math.round(rect.w * source.size.width));
  const height = Math.min(source.size.height - top, Math.round(rect.h * source.size.height));
  return sharp(source.bytes).extract({ left, top, width, height }).jpeg({ quality: 90 }).toBuffer();
}

const RULES = `List every visible architectural element as its own item: every classroom, toilet block, art room, staff room, staircase, corridor or circulation space, pergola, column, glazed portion and block. A room that repeats is listed once per room, never merged. label: the text written beside or inside the element, or a short functional name with labelSource "inferred". kind: one of ${KIND_LIST}. Do not list notebook lines, arrows, dimension lines or writing that is not an element.`;

/** Builds one pass's system text, prompt, response schema and images. */
export async function passCall(source: Source, request: PassRequest): Promise<PassCall> {
  const full: PassImage = { label: "Full drawing", bytes: source.bytes };
  switch (request.pass) {
    case "understand":
      return {
        system: SYSTEM,
        prompt: "Classify this reference. Give its type (plan, elevation, section, perspective, sketch, photo or unknown), the building typology, the floor levels written or clearly shown, the handwritten annotations as written, the overall configuration in one sentence, and any curved elements. Do not measure anything.",
        schema: UnderstandingSchema,
        images: [full],
      };
    case "inventory": {
      const hints = request.hints
        ? `Context from the first pass: typology "${request.hints.typology}"; levels ${request.hints.levels.join(", ") || "none written"}; handwritten annotations ${request.hints.handwrittenAnnotations.join(", ") || "none"}.`
        : "";
      if (!request.tile) {
        return {
          system: SYSTEM,
          prompt: `${hints}\n${RULES}\nbox_2d: the element's bounding box as [ymin, xmin, ymax, xmax] on a 0 to 1000 grid of the full image.`,
          schema: WireInventory,
          images: [full],
        };
      }
      const crop = await cropTo(source, request.tile);
      return {
        system: SYSTEM,
        prompt: `${hints}\nThe first image is a crop of the full drawing covering ${fmt(request.tile)} (normalised to the full image). The second image is the full drawing for context. List only elements whose centre lies inside the crop.\n${RULES}\nbox_2d: the element's bounding box as [ymin, xmin, ymax, xmax] on a 0 to 1000 grid of THE CROP.`,
        schema: WireInventory,
        images: [{ label: "Crop", bytes: crop }, full],
      };
    }
    case "coverage": {
      const known = request.known.map((item) => `${item.kind}: ${item.label}`).join("; ") || "none yet";
      return {
        system: SYSTEM,
        prompt: `The inventory so far lists: ${known}. Look at the whole drawing and list any architectural element that is visible but missing from this inventory, including a labelled room, stair or block that appears again. Use the kinds ${KIND_LIST}. box_2d: each element's bounding box as [ymin, xmin, ymax, xmax] on a 0 to 1000 grid of the full image. If nothing is missing, return an empty list.`,
        schema: WireCoverage,
        images: [full],
      };
    }
    case "shapes": {
      const list = request.items.map((item) => {
        const cx = Math.round((item.region.x + item.region.w / 2) * GRID);
        const cy = Math.round((item.region.y + item.region.h / 2) * GRID);
        return `${item.id} "${item.label}" (${item.kind}) centred near x=${cx}, y=${cy}`;
      }).join("; ");
      return {
        system: SYSTEM,
        prompt: `Trace an outline for each element: ${list}. Use kind "polygon" for rooms, blocks and toilet blocks; approximate a circular room with a polygon of at most 24 points; "polyline" for a straight stair run or a centre line; "arc" for a curved stair or curved wall, sampled along the curve. Points are x (to the right) and y (down) on a 0 to 1000 grid of the full image, at most 40 per element. Only trace the elements listed.`,
        schema: WireShapes,
        images: [full],
      };
    }
  }
}

/** Parses a model answer for one pass and returns it in the shape the pure module validates. */
export function toPassShape(request: PassRequest, raw: unknown): unknown {
  if (request.pass === "inventory") {
    const parsed = WireInventory.safeParse(raw);
    if (!parsed.success) return raw;
    return {
      items: parsed.data.items.map(({ box_2d, ...item }) => ({ ...item, region: boxToRegion(box_2d) })),
    };
  }
  if (request.pass === "coverage") {
    const parsed = WireCoverage.safeParse(raw);
    if (!parsed.success) return raw;
    return { missing: parsed.data.missing.map(({ box_2d, ...item }) => ({ ...item, region: boxToRegion(box_2d) })) };
  }
  if (request.pass === "shapes") {
    const parsed = WireShapes.safeParse(raw);
    if (!parsed.success) return raw;
    return {
      shapes: parsed.data.shapes.map((shape) => ({
        ...shape,
        points: shape.points.map((p) => ({ x: p.x / GRID, y: p.y / GRID })),
      })),
    };
  }
  return raw;
}

/** Adapts the model call into the PassRunner the deterministic orchestrator expects. */
export function geminiRunner(source: Source, call: ModelCall): PassRunner {
  return async (request) => {
    const args = await passCall(source, request);
    const raw = await call(args);
    return toPassShape(request, raw);
  };
}

const TRANSIENT = /(429|503)|request limit|high demand|temporarily|UNAVAILABLE|RESOURCE_EXHAUSTED/i;

/**
 * Retries one pass on rate limits and overload, the transient failures measured on the free tier. Each
 * retry is a further model call, so attempts are bounded and the orchestrator still counts the pass once.
 */
export function withRetries(call: ModelCall, options: { attempts: number; delaysMs: number[] }): ModelCall {
  return async (args) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return await call(args);
      } catch (error) {
        const message = String((error as Error)?.message ?? error);
        const retryable = (error as { retryable?: boolean })?.retryable === true || TRANSIENT.test(message);
        if (!retryable || attempt >= options.attempts) throw error;
        await new Promise((resolve) => setTimeout(resolve, options.delaysMs[Math.min(attempt, options.delaysMs.length - 1)]));
      }
    }
  };
}

/** Runs the whole recognition against one source image. The whole-analysis header call is the first of the budget. */
export function recogniseDrawing(source: Source, call: ModelCall, maxCalls = RECOGNITION_BUDGET.maxCalls - 1, skipUnderstand = false): Promise<RecognitionResult> {
  return recognise({
    size: source.size,
    run: geminiRunner(source, withRetries(call, { attempts: 2, delaysMs: [4000, 12000] })),
    maxCalls,
    skipUnderstand,
    reserveCalls: 1,
    maxTiles: RECOGNITION_BUDGET.maxTiles,
    tileGrid: RECOGNITION_BUDGET.tileGrid,
    tileOverlap: RECOGNITION_BUDGET.tileOverlap,
  });
}

/** Converts recognised elements to the Element contract the rest of Vision reads. */
export function elementsFromRecognition(result: RecognitionResult, source = 0): Element[] {
  // The first reference keeps the plain ids the single-reference path always used. Any other reference gets a
  // prefix, so its "classroom-1" cannot be mistaken for the first reference's "classroom-1".
  const prefix = source === 0 ? "" : `r${source}-`;
  return result.elements.slice(0, 60).map((element) => {
    const written = element.labelSource === "written";
    return {
      id: `${prefix}${element.id}`.slice(0, 40),
      type: element.kind,
      label: element.label.slice(0, 120),
      region: element.region,
      attributes: [],
      dimension: null,
      evidence: written ? "Label read from the drawing." : "Function inferred from the drawing.",
      confidence: written ? "high" : "medium",
      suggestedIntent: "unspecified",
      provenance: written ? "observed" : "inferred",
      imageIndex: source,
      shape: element.shape,
      level: element.level ?? undefined,
    } satisfies Element;
  });
}

/** Decodes a request image, applies its EXIF orientation once, and measures the upright copy every pass uses. */
export async function sourceFromBase64(data: string): Promise<Source> {
  const upright = await sharp(Buffer.from(data, "base64")).rotate().jpeg({ quality: 92 }).toBuffer();
  const meta = await sharp(upright).metadata();
  if (!meta.width || !meta.height) throw new Error("Image has no readable size.");
  return { bytes: upright, size: { width: meta.width, height: meta.height } };
}
