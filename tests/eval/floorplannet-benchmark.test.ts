import { it } from "vitest";
import fs from "node:fs";
import sharp from "sharp";
import * as ort from "onnxruntime-node";
import { prepareSketchPhoto } from "@/lib/image-processing/sketch";
import { SketchModel } from "@/lib/vision/schemas";
import { shapePoints } from "@/lib/geometry/building";

// Opt-in (VITEST_EVAL=1 FPN_MODEL=…/floorplannet_lite.onnx SKETCH_OUT=…): runs FloorPlanNet's shipped
// browser model (MIT, trained on synthetic plans) on the real notebook photos, raw and after Studio's
// local sketch clean-up, and scores its wall pixels against the hand traces. The model file is not
// part of this repository.
const PHOTOS = ["school-plan-a", "school-plan-b", "school-pergola-plan", "school-curved-elevation"];
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];
const COLOURS = [[255, 255, 255], [200, 30, 30], [240, 220, 160], [30, 160, 80], [40, 90, 220]];

type Rgba = { data: Uint8ClampedArray; width: number; height: number };

async function load(name: string, side: number): Promise<Rgba> {
  const { data, info } = await sharp(`tests/fixtures/sketches/${name}.jpg`).rotate()
    .resize({ width: side, height: side, fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8ClampedArray(data), width: info.width, height: info.height };
}

async function segment(session: ort.InferenceSession, img: Rgba, maxSide: number) {
  const scale = maxSide / Math.max(img.width, img.height);
  const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
  const W = Math.ceil(w / 32) * 32, H = Math.ceil(h / 32) * 32;
  const resized = await sharp(Buffer.from(img.data), { raw: { width: img.width, height: img.height, channels: 4 } })
    .resize(w, h).extend({ right: W - w, bottom: H - h, background: "#ffffff" }).removeAlpha().raw().toBuffer();
  const plane = W * H, input = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) input[c * plane + i] = (resized[3 * i + c] / 255 - MEAN[c]) / STD[c];
  const t0 = performance.now();
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, H, W]) });
  const ms = performance.now() - t0;
  const logits = out[session.outputNames[0]].data as Float32Array;
  const label = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let best = 0;
    for (let k = 1; k < 5; k++) if (logits[k * plane + y * W + x] > logits[best * plane + y * W + x]) best = k;
    label[y * w + x] = best;
  }
  return { label, w, h, ms };
}

/** Ground-truth wall pixels: the traced outlines drawn as 3 px lines at mask resolution. */
function traceWalls(name: string, w: number, h: number): Uint8Array | null {
  const path = `tests/fixtures/sketches/${name}.trace.json`;
  if (!fs.existsSync(path)) return null;
  const trace = JSON.parse(fs.readFileSync(path, "utf8"));
  const model = SketchModel.parse(trace.model);
  const mask = new Uint8Array(w * h);
  const dot = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const px = Math.round(x) + dx, py = Math.round(y) + dy;
      if (px >= 0 && py >= 0 && px < w && py < h) mask[py * w + px] = 1;
    }
  };
  for (const space of model.spaces) {
    if (/door|window|stair|pergola/i.test(space.type)) continue;
    const { points, closed } = shapePoints(space.shape, 1);
    const pts = points.map(([x, y]) => [x * w, (1 - y) * h]);
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      const n = Math.ceil(Math.hypot(bx - ax, by - ay));
      for (let t = 0; t <= n; t++) dot(ax + ((bx - ax) * t) / Math.max(1, n), ay + ((by - ay) * t) / Math.max(1, n));
    }
  }
  return mask;
}

/** Share of `a` pixels within `r` px of a `b` pixel. */
function within(a: Uint8Array, b: Uint8Array, w: number, h: number, r: number) {
  let hit = 0, total = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!a[y * w + x]) continue;
    total++;
    search: for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const px = x + dx, py = y + dy;
      if (px >= 0 && py >= 0 && px < w && py < h && b[py * w + px]) { hit++; break search; }
    }
  }
  return total ? hit / total : 0;
}

it.each(PHOTOS)("FloorPlanNet on %s", async (name) => {
  const model = process.env.FPN_MODEL, out = process.env.SKETCH_OUT;
  if (!model || !out) return;
  const session = await ort.InferenceSession.create(model);
  const raw = await load(name, 1600);
  const cleaned = prepareSketchPhoto(raw).image;
  const rows: string[] = [];
  for (const [variant, img] of [["raw", raw], ["cleaned", cleaned]] as const) {
    for (const side of [512, 1024]) {
      const { label, w, h, ms } = await segment(session, img, side);
      const counts = [0, 0, 0, 0, 0];
      label.forEach((k) => counts[k]++);
      const share = counts.map((c) => +(c / label.length * 100).toFixed(1));
      let score = "";
      const truth = traceWalls(name, w, h);
      if (truth) {
        const wall = label.map((k) => (k === 1 || k === 3 || k === 4 ? 1 : 0));
        const r = Math.max(2, Math.round(w / 170));
        score = ` wall recall ${(within(truth, wall, w, h, r) * 100).toFixed(0)}% precision ${(within(wall, truth, w, h, r) * 100).toFixed(0)}%`;
      }
      rows.push(`${variant} ${side}px ${ms.toFixed(0)} ms · bg/wall/room/door/window % ${share.join("/")}${score}`);
      const rgb = Buffer.alloc(w * h * 3);
      label.forEach((k, i) => rgb.set(COLOURS[k], i * 3));
      await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).png().toFile(`${out}/fpn-${name}-${variant}-${side}.png`);
    }
  }
  fs.appendFileSync(`${out}/fpn-results.txt`, `${name}\n  ${rows.join("\n  ")}\n`);
}, 120_000);
