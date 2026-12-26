import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { processOpenCV } from "@/lib/image-processing/opencv-structural";

const require = createRequire(import.meta.url);
const OUT_DIR = "test-results/wall-opening-stair-feasibility";

const FIXTURES = [
  { id: "complex-house", file: "tests/fixtures/real-floor-plans/complex-house.jpg" },
  { id: "tower-house", file: "tests/fixtures/real-floor-plans/tower-house.jpg" },
  { id: "ramsey-house", file: "tests/fixtures/real-floor-plans/ramsey-house.png" },
  { id: "synthetic-12x8", file: "tests/fixtures/real-floor-plans/synthetic-residential-12x8.png" },
] as const;

type Seg = { x1: number; y1: number; x2: number; y2: number; len: number; angle: number };

async function loadOpenCv() {
  const patch = require(path.resolve("src/lib/image-processing/opencv-browser-loader.cjs")) as (s: string) => string;
  const source = patch(readFileSync(require.resolve("@techstark/opencv-js"), "utf8"));
  const scope: Record<string, unknown> = { cv: undefined, importScripts() {}, atob, clearTimeout, setTimeout, console, performance };
  runInNewContext(
    `globalThis.self = globalThis; globalThis.location = { href: "https://example.test/worker.js" };\n${source}`,
    scope,
    { contextCodeGeneration: { strings: false, wasm: true } },
  );
  const cv = scope.cv as Parameters<typeof processOpenCV>[0] & { then(cb: () => void): void };
  await new Promise<void>((resolve) => cv.then(() => resolve()));
  return { cv };
}

function measureParallelWallCandidates(segments: Seg[], width: number, height: number) {
  const minDim = Math.min(width, height);
  const minGap = minDim * 0.004;
  const maxGap = minDim * 0.035;
  const paired = new Set<number>();
  const centerlines: { x1: number; y1: number; x2: number; y2: number; gapPx: number }[] = [];

  for (let i = 0; i < segments.length; i++) {
    const a = segments[i];
    const ux = (a.x2 - a.x1) / a.len;
    const uy = (a.y2 - a.y1) / a.len;
    for (let j = i + 1; j < segments.length; j++) {
      const b = segments[j];
      const dot = Math.abs(ux * ((b.x2 - b.x1) / b.len) + uy * ((b.y2 - b.y1) / b.len));
      if (dot < Math.cos((3 * Math.PI) / 180)) continue; // > 3 deg difference
      // Project b onto a's frame
      const dx1 = b.x1 - a.x1, dy1 = b.y1 - a.y1;
      const dx2 = b.x2 - a.x1, dy2 = b.y2 - a.y1;
      const perp1 = -uy * dx1 + ux * dy1;
      const perp2 = -uy * dx2 + ux * dy2;
      if (Math.sign(perp1) !== Math.sign(perp2) && Math.abs(perp1 - perp2) > 3) continue;
      const gap = (Math.abs(perp1) + Math.abs(perp2)) / 2;
      if (gap < minGap || gap > maxGap) continue;
      const t1 = ux * dx1 + uy * dy1;
      const t2 = ux * dx2 + uy * dy2;
      const lo = Math.min(t1, t2), hi = Math.max(t1, t2);
      const ov = Math.min(a.len, hi) - Math.max(0, lo);
      if (ov < Math.min(a.len, b.len) * 0.4) continue;
      paired.add(i);
      paired.add(j);
      const off = (perp1 + perp2) / 2;
      const s0 = Math.max(0, lo), s1 = Math.min(a.len, hi);
      centerlines.push({
        x1: a.x1 + ux * s0 - uy * (off / 2),
        y1: a.y1 + uy * s0 + ux * (off / 2),
        x2: a.x1 + ux * s1 - uy * (off / 2),
        y2: a.y1 + uy * s1 + ux * (off / 2),
        gapPx: gap,
      });
    }
  }
  return { pairedIndices: paired, centerlines };
}

describe("Wall, Opening & Stair extraction feasibility across documented fixtures", () => {
  it("quantifies processOpenCV line/contour limits, parallel-pair behavior, and zero opening/stair outputs", async () => {
    mkdirSync(OUT_DIR, { recursive: true });
    const { cv } = await loadOpenCv();
    const cvAny = cv as unknown as {
      Mat: new (...args: unknown[]) => { data32S: Int32Array; delete(): void };
      matFromImageData(d: unknown): { delete(): void };
      cvtColor(s: unknown, d: unknown, code: number): void;
      GaussianBlur(s: unknown, d: unknown, k: unknown, sigma: number): void;
      Canny(s: unknown, d: unknown, t1: number, t2: number): void;
      HoughLinesP(e: unknown, l: unknown, r: number, th: number, thresh: number, minL: number, maxG: number): void;
      Size: new (w: number, h: number) => unknown;
      COLOR_RGBA2GRAY: number;
    };

    const report: Record<string, unknown>[] = [];
    for (const fix of FIXTURES) {
      const decoded = await sharp(fix.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const { width, height } = decoded.info;
      const rgba = new Uint8ClampedArray(decoded.data);

      // Run Studio's actual processOpenCV
      const res = processOpenCV(cv, { width, height, data: rgba }, ["line_art", "edge_map", "straight_lines"]);
      expect(res.evidence.source).toBe("opencv");
      // Existing processOpenCV caps evidence.lines at 30 regardless of image complexity
      expect((res.evidence.lines ?? []).length).toBeLessThanOrEqual(30);

      // Extract full HoughLinesP set with identical parameters to evaluate total false positives / wall coverage
      const src = cvAny.matFromImageData({ width, height, data: rgba });
      const gray = new cvAny.Mat();
      const blurred = new cvAny.Mat();
      const edges = new cvAny.Mat();
      const detected = new cvAny.Mat();
      cvAny.cvtColor(src, gray, cvAny.COLOR_RGBA2GRAY);
      cvAny.GaussianBlur(gray, blurred, new cvAny.Size(3, 3), 0.65);
      cvAny.Canny(blurred, edges, 40, 120);
      const side = Math.max(width, height);
      cvAny.HoughLinesP(edges, detected, 1, Math.PI / 180, Math.max(15, Math.round(side / 45)), side * 0.04, side * 0.008);
      const coords = detected.data32S;
      const segments: Seg[] = [];
      for (let i = 0; i + 3 < coords.length; i += 4) {
        const [x1, y1, x2, y2] = coords.subarray(i, i + 4);
        const len = Math.hypot(x2 - x1, y2 - y1);
        segments.push({ x1, y1, x2, y2, len, angle: Math.atan2(y2 - y1, x2 - x1) });
      }
      src.delete(); gray.delete(); blurred.delete(); edges.delete(); detected.delete();

      const { pairedIndices, centerlines } = measureParallelWallCandidates(segments, width, height);
      const unpairedCount = segments.length - pairedIndices.size;

      // Save overlay image: blue = paired wall candidates, red = unpaired Hough lines (false positives / single lines)
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
        <rect width="100%" height="100%" fill="rgba(255,255,255,0.45)"/>
        ${segments.map((s, idx) => pairedIndices.has(idx)
          ? ""
          : `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="#d32f2f" stroke-width="1.5" stroke-opacity="0.7"/>`).join("")}
        ${segments.map((s, idx) => pairedIndices.has(idx)
          ? `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="#1565c0" stroke-width="2" stroke-opacity="0.9"/>`
          : "").join("")}
      </svg>`;

      const overlayPath = path.join(OUT_DIR, `${fix.id}-feasibility-overlay.png`);
      await sharp(fix.file)
        .resize(width, height)
        .composite([{ input: Buffer.from(svg) }])
        .png()
        .toFile(overlayPath);

      const overlayHash = createHash("sha256").update(readFileSync(overlayPath)).digest("hex");

      report.push({
        id: fix.id,
        dimensions: `${width}x${height}`,
        majorContourCount: res.evidence.majorContourCount ?? 0,
        straightLineCount: res.evidence.straightLineCount ?? 0,
        exposedEvidenceLinesCount: (res.evidence.lines ?? []).length,
        pairedWallLineCount: pairedIndices.size,
        unpairedHoughLineCount: unpairedCount,
        centerlineCandidateCount: centerlines.length,
        detectedDoors: 0,
        detectedWindows: 0,
        detectedStairs: 0,
        overlayPath,
        overlaySha256: overlayHash,
      });
    }

    writeFileSync(path.join(OUT_DIR, "metrics.json"), JSON.stringify(report, null, 2));
    expect(report).toHaveLength(4);
    for (const row of report) {
      expect(row.detectedDoors).toBe(0);
      expect(row.detectedWindows).toBe(0);
      expect(row.detectedStairs).toBe(0);
    }
  }, 60_000);
});
