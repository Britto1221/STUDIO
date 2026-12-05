import { it } from "vitest";
import fs from "node:fs";
import sharp from "sharp";
import { z } from "zod";
import { WallNode, extractRooms } from "@pascal-app/core";
import { generateJson } from "@/lib/gemini/provider";
import { readEnv } from "./recognition-lab.test";
import { overlaySvg, scoreOutlines, type Outline } from "./geometry-score";

// Opt-in live baseline: Pascal's own photo-to-scene reading (pascalorg/editor, packages/mcp/src/tools/photo-to-scene,
// MIT licence), run through the same Gemini models as Studio's layout-first reading so the two can be compared.
//   VITEST_EVAL=1 PASCAL_BASELINE=1 RECOG_MODEL=<model> RECOG_PHOTOS=school-plan-a SKETCH_OUT=<dir> [PASCAL_RAW=<file>]
// Its system prompt and instruction are used verbatim. Two differences, both in the baseline's favour: Gemini's
// JSON mode enforces the schema (Pascal parses free text), and the token limit is 8000 rather than 2000.
// Pascal answers in metres with an origin of the model's choosing, so for scoring only its drawing is placed on
// the photo by fitting the bounds of its walls to the bounds of the manual annotation, with y flipped or not,
// whichever scores better. Studio's reading gets no such help: it reads image coordinates directly.

const SYSTEM_PROMPT = `You are a vision assistant that extracts structured floor-plan data from an image.
Your ONLY job: return a JSON object that exactly matches this schema — no prose, no markdown fences.

{
  "walls": [{ "start": [x, z], "end": [x, z], "thickness": number?, "height": number? }, ...],
  "rooms": [{ "name": string, "polygon": [[x,z], ...], "approximateAreaSqM": number? }, ...],
  "approximateDimensions": { "widthM": number, "depthM": number },
  "confidence": number 0..1
}

Coordinates are in metres. Origin can be the floor plan's centre or bottom-left — be consistent.
Only include a wall height when it is visibly measured or annotated in the image.
If the image is unclear, lower the confidence score but still produce your best attempt.
DO NOT wrap the JSON in markdown. DO NOT explain. Just output the raw JSON.`;
const INSTRUCTION = "Analyze this floor plan. Return ONLY the JSON described by the system prompt.";

const Pt = z.tuple([z.number(), z.number()]);
const Vision = z.object({
  walls: z.array(z.object({ start: Pt, end: Pt, thickness: z.number().nullable(), height: z.number().nullable() })),
  rooms: z.array(z.object({ name: z.string(), polygon: z.array(Pt), approximateAreaSqM: z.number().nullable() })),
  approximateDimensions: z.object({ widthM: z.number(), depthM: z.number() }),
  confidence: z.number(),
});
type Vision = z.infer<typeof Vision>;
type P = [number, number];

function truthBounds(spaces: Outline[]) {
  const pts: P[] = spaces.flatMap((o) => o.shape.points.length ? o.shape.points as P[]
    : o.shape.center ? [[o.shape.center[0] - (o.shape.radiusX ?? 0), o.shape.center[1] - (o.shape.radiusY ?? o.shape.radiusX ?? 0)], [o.shape.center[0] + (o.shape.radiusX ?? 0), o.shape.center[1] + (o.shape.radiusY ?? o.shape.radiusX ?? 0)]] as P[] : []);
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])) };
}

const poly = (id: string, label: string, points: P[]): Outline => ({ id, label, type: "room", shape: { kind: "polygon", points, center: null, radiusX: null, radiusY: null } });

it("Pascal photo-to-scene baseline", async () => {
  const out = process.env.SKETCH_OUT;
  if (!out || !process.env.PASCAL_BASELINE) return;
  const env = readEnv(".env.local");
  const model = process.env.RECOG_MODEL || env.GEMINI_MODEL;
  const tag = model.replace(/[^a-z0-9.-]/gi, "_");
  for (const photo of (process.env.RECOG_PHOTOS ?? "school-plan-a").split(",")) {
    const bytes = fs.readFileSync(`tests/fixtures/sketches/${photo}.jpg`);
    const meta = await sharp(bytes).metadata();
    const width = meta.width!, height = meta.height!, aspect = width / height;
    const trace = JSON.parse(fs.readFileSync(`tests/fixtures/sketches/${photo}.trace.json`, "utf8")) as { aspect: number; model: { spaces: Outline[] } };

    let vision: Vision, usage = { seconds: 0, tokensIn: 0, tokensOut: 0 };
    if (process.env.PASCAL_RAW) vision = Vision.parse(JSON.parse(fs.readFileSync(process.env.PASCAL_RAW, "utf8")));
    else {
      const started = Date.now();
      const r = await generateJson({
        apiKey: env.GEMINI_API_KEY, model, system: SYSTEM_PROMPT, schema: Vision, maxOutputTokens: 8000,
        parts: [{ inlineData: { mimeType: "image/jpeg", data: bytes.toString("base64") } }, { text: INSTRUCTION }],
        signal: AbortSignal.timeout(Number(process.env.LAYOUT_TIMEOUT_S ?? 300) * 1000),
      });
      vision = r.data;
      usage = { seconds: (Date.now() - started) / 1000, tokensIn: r.tokensIn ?? 0, tokensOut: r.tokensOut ?? 0 };
      fs.writeFileSync(`${out}/pascal-${photo}-${tag}.json`, JSON.stringify(vision, null, 2));
    }

    // Pascal's own rooms from the walls it reported (its room extraction), beside the rooms the model listed.
    const walls = vision.walls.map((w, i) => WallNode.parse({ id: `wall_${String(i).padStart(4, "0")}`, start: w.start, end: w.end, thickness: w.thickness ?? 0.2, height: 2.6 }));
    const faces = walls.length ? extractRooms(walls, { includeHoles: true }) : [];

    const all: P[] = [...vision.walls.flatMap((w) => [w.start, w.end] as P[]), ...vision.rooms.flatMap((r) => r.polygon as P[])];
    const m = { x0: Math.min(...all.map((p) => p[0])), x1: Math.max(...all.map((p) => p[0])), y0: Math.min(...all.map((p) => p[1])), y1: Math.max(...all.map((p) => p[1])) };
    const t = truthBounds(trace.model.spaces);
    const place = (flip: boolean) => ([x, y]: P): P => [
      t.x0 + ((x - m.x0) / (m.x1 - m.x0 || 1)) * (t.x1 - t.x0),
      t.y0 + ((flip ? m.y1 - y : y - m.y0) / (m.y1 - m.y0 || 1)) * (t.y1 - t.y0),
    ];
    const attempt = (flip: boolean) => {
      const at = place(flip);
      const listed = vision.rooms.filter((r) => r.polygon.length >= 3).map((r, i) => poly(`r${i}`, r.name, (r.polygon as P[]).map(at)));
      const extracted = faces.map((f, i) => poly(`f${i}`, `face ${i + 1}`, (f.referencePolygon as P[]).map(at)));
      return { flip, listed, extracted, listedScore: scoreOutlines(listed, trace.model.spaces, trace.aspect), extractedScore: scoreOutlines(extracted, trace.model.spaces, trace.aspect) };
    };
    const best = [attempt(false), attempt(true)].sort((a, b) => b.listedScore.summary.meanIou - a.listedScore.summary.meanIou)[0];

    const svg = overlaySvg(width, height, [{ outlines: trace.model.spaces, colour: "#16a34a", dash: true }, { outlines: best.listed, colour: "#e11d48" }]);
    const wallSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${vision.walls.map((w) => {
      const a = place(best.flip)(w.start as P), b = place(best.flip)(w.end as P);
      return `<line x1="${a[0] * width}" y1="${a[1] * height}" x2="${b[0] * width}" y2="${b[1] * height}" stroke="#e11d48" stroke-width="6"/>`;
    }).join("")}</svg>`;
    const left = await sharp(bytes).composite([{ input: Buffer.from(svg) }]).toBuffer();
    const right = await sharp(bytes).composite([{ input: Buffer.from(wallSvg) }]).toBuffer();
    const strip = await sharp({ create: { width: width * 2 + 40, height, channels: 3, background: "#ffffff" } })
      .composite([{ input: left, left: 0, top: 0 }, { input: right, left: width + 40, top: 0 }]).png().toBuffer();
    await sharp(strip).resize({ width: 1800 }).jpeg({ quality: 80 }).toFile(`${out}/pascal-side-by-side-${photo}-${tag}.jpg`);

    fs.writeFileSync(`${out}/pascal-score-${photo}-${tag}.json`, JSON.stringify({ flip: best.flip, listed: best.listedScore, extracted: best.extractedScore }, null, 2));
    fs.appendFileSync(`${out}/pascal-results.jsonl`, `${JSON.stringify({
      photo, model, usage, aspect, read: { walls: vision.walls.length, rooms: vision.rooms.length, confidence: vision.confidence, dims: vision.approximateDimensions },
      listedRooms: best.listedScore.summary, roomsFromItsWalls: best.extractedScore.summary,
    })}\n`);
  }
}, 1_800_000);
