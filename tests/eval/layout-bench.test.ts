import { it } from "vitest";
import fs from "node:fs";
import sharp from "sharp";
import { generateJson } from "@/lib/gemini/provider";
import { applyReview, layoutCall, reviewCall, toLayoutReading } from "@/lib/gemini/layout";
import { sourceFromBase64, type PassCall, type Source } from "@/lib/gemini/recognition";
import { LayoutReading, planLayout, type PlanLayout } from "@/lib/vision/layout";
import { layoutSvg } from "@/lib/vision/layout-svg";
import { readEnv } from "./recognition-lab.test";
import { scoreOutlines, type Outline } from "./geometry-score";

// Opt-in live benchmark of the layout-first reading (one call per photo, one more with LAYOUT_REVIEW=1).
//   VITEST_EVAL=1 LAYOUT_BENCH=1 RECOG_MODEL=<model> RECOG_PHOTOS=school-plan-a SKETCH_OUT=<dir> [LAYOUT_REVIEW=1]
// LAYOUT_RAW=<reading.json> re-runs the deterministic stages on a saved reading with no reading call.
// Writes the raw reading, the layout, side-by-side images (drawing | reconstructed plan) and a score against the
// manual annotation where one exists (tests/fixtures/sketches/<photo>.trace.json: ground truth for scoring only).

async function call(env: Record<string, string>, model: string, args: PassCall) {
  const started = Date.now();
  const result = await generateJson({
    apiKey: env.GEMINI_API_KEY, model, system: args.system, schema: args.schema, maxOutputTokens: Number(process.env.LAYOUT_MAX_TOKENS ?? 32000),
    parts: [{ text: args.prompt }, ...args.images.flatMap((image) => [{ text: image.label }, { inlineData: { mimeType: "image/jpeg", data: image.bytes.toString("base64") } }])],
    signal: AbortSignal.timeout(Number(process.env.LAYOUT_TIMEOUT_S ?? 300) * 1000),
  });
  return { data: result.data, seconds: (Date.now() - started) / 1000, tokensIn: result.tokensIn ?? 0, tokensOut: result.tokensOut ?? 0 };
}

async function sideBySide(source: Source, layout: PlanLayout, file: string) {
  const { width, height } = source.size;
  const plan = await sharp(Buffer.from(layoutSvg(layout, { width, height, mode: "plan" }))).png().toBuffer();
  const over = await sharp(source.bytes).composite([{ input: Buffer.from(layoutSvg(layout, { width, height, mode: "overlay" })) }]).toBuffer();
  // sharp resizes before it composites, so the composite is made first and resized as its own image.
  const strip = await sharp({ create: { width: width * 3 + 80, height, channels: 3, background: "#ffffff" } })
    .composite([{ input: source.bytes, left: 0, top: 0 }, { input: over, left: width + 40, top: 0 }, { input: plan, left: width * 2 + 80, top: 0 }])
    .png().toBuffer();
  await sharp(strip).resize({ width: 2400 }).jpeg({ quality: 80 }).toFile(file);
}

function score(photo: string, layout: PlanLayout) {
  const tracePath = `tests/fixtures/sketches/${photo}.trace.json`;
  if (!fs.existsSync(tracePath)) return null;
  const trace = JSON.parse(fs.readFileSync(tracePath, "utf8")) as { aspect: number; model: { spaces: Outline[] } };
  const found: Outline[] = layout.rooms.map((r) => ({ id: r.id, label: r.label ?? "unnamed", type: "room", shape: { kind: "polygon", points: r.outline, center: null, radiusX: null, radiusY: null } }));
  return scoreOutlines(found, trace.model.spaces, trace.aspect);
}

const summary = (layout: PlanLayout) => ({
  walls: layout.walls.length, rooms: layout.rooms.length, named: layout.rooms.filter((r) => r.label).length,
  issues: layout.issues.reduce<Record<string, number>>((m, i) => ({ ...m, [i.kind]: (m[i.kind] ?? 0) + 1 }), {}),
});

it("layout-first reading benchmark", async () => {
  const out = process.env.SKETCH_OUT;
  if (!out || !process.env.LAYOUT_BENCH) return;
  const env = readEnv(".env.local");
  const model = process.env.RECOG_MODEL || env.GEMINI_MODEL;
  const tag = model.replace(/[^a-z0-9.-]/gi, "_");
  for (const photo of (process.env.RECOG_PHOTOS ?? "school-plan-a").split(",")) {
    const source = await sourceFromBase64(fs.readFileSync(`tests/fixtures/sketches/${photo}.jpg`).toString("base64"));
    const aspect = source.size.width / source.size.height;
    const usage = { calls: 0, seconds: 0, tokensIn: 0, tokensOut: 0 };
    const spend = (r: { seconds: number; tokensIn: number; tokensOut: number }) => { usage.calls++; usage.seconds += r.seconds; usage.tokensIn += r.tokensIn; usage.tokensOut += r.tokensOut; };

    let reading: LayoutReading;
    if (process.env.LAYOUT_RAW) reading = LayoutReading.parse(JSON.parse(fs.readFileSync(process.env.LAYOUT_RAW, "utf8")));
    else {
      const r = await call(env, model, layoutCall(source));
      spend(r);
      reading = toLayoutReading(r.data);
      fs.writeFileSync(`${out}/reading-${photo}-${tag}.json`, JSON.stringify(reading, null, 2));
    }
    const first = planLayout(reading, 0, aspect);
    fs.writeFileSync(`${out}/layout-${photo}-${tag}.json`, JSON.stringify(first, null, 2));
    await sideBySide(source, first, `${out}/side-by-side-${photo}-${tag}.jpg`);
    const firstScore = score(photo, first);

    let reviewed: PlanLayout | null = null, change = null;
    if (process.env.LAYOUT_REVIEW) {
      const r = await call(env, model, await reviewCall(source, first));
      spend(r);
      fs.writeFileSync(`${out}/review-${photo}-${tag}.json`, JSON.stringify(r.data, null, 2));
      const corrected = applyReview(first, r.data);
      change = { added: corrected.added, removed: corrected.removed };
      reviewed = planLayout(corrected.reading, 0, aspect);
      fs.writeFileSync(`${out}/layout-reviewed-${photo}-${tag}.json`, JSON.stringify(reviewed, null, 2));
      await sideBySide(source, reviewed, `${out}/side-by-side-reviewed-${photo}-${tag}.jpg`);
    }
    const reviewedScore = reviewed ? score(photo, reviewed) : null;
    if (firstScore) fs.writeFileSync(`${out}/layout-score-${photo}-${tag}.json`, JSON.stringify({ first: firstScore, reviewed: reviewedScore }, null, 2));
    const line = {
      photo, model, usage, read: { walls: reading.walls.length, ovals: reading.ovals.length, labels: reading.labels.length, openings: reading.openings.length, stairs: reading.stairs.length },
      first: { ...summary(first), geometry: firstScore?.summary ?? null },
      ...(reviewed ? { review: change, reviewed: { ...summary(reviewed), geometry: reviewedScore?.summary ?? null } } : {}),
    };
    fs.appendFileSync(`${out}/layout-results.jsonl`, `${JSON.stringify(line)}\n`);
  }
}, 1_800_000);
