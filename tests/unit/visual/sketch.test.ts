import { describe, expect, it } from "vitest";
import type { Img } from "@/lib/image-processing/ops";
import {
  detectRuledLines, findDuplicates, fingerprintDistance, prepareSketchPhoto, ruledChain, sketchFingerprint, suppressRuledLines,
} from "@/lib/image-processing/sketch";

// Synthetic drawings: deterministic stand-ins for notebook photos. The real photos are covered by the
// opt-in evaluation in tests/eval (VITEST_EVAL=1), which writes images for visual inspection.

function blank(width: number, height: number, value = 238): Img {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = data[i + 1] = data[i + 2] = value; data[i + 3] = 255; }
  return { data, width, height };
}
const lum = (img: Img, x: number, y: number) => img.data[(y * img.width + x) * 4];
function paint(img: Img, x: number, y: number, v: number) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(img.data[i], v);
}
function rect(img: Img, x0: number, y0: number, x1: number, y1: number, v: number) {
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) paint(img, x, y, v);
}
function ring(img: Img, cx: number, cy: number, r: number, v: number, t = 3) {
  for (let y = cy - r - t; y <= cy + r + t; y++)
    for (let x = cx - r - t; x <= cx + r + t; x++) if (Math.abs(Math.hypot(x - cx, y - cy) - r) < t / 2) paint(img, x, y, v);
}

/** Ruled notebook page with a slight tilt, plus a plan drawn in darker pen across the rules. */
function notebook({ tilt = 0.02 } = {}) {
  const img = blank(640, 820);
  for (let k = 0; k < 26; k++) for (let x = 0; x < img.width; x++) {
    const y = Math.round(40 + k * 30 + x * tilt);
    paint(img, x, y, 175); paint(img, x, y + 1, 190);
  }
  rect(img, 300, 80, 304, 760, 50); // a wall crossing every rule
  rect(img, 120, 400, 520, 404, 50); // a wall running along the rules' direction
  ring(img, 420, 250, 90, 60); // a circular room
  return img;
}

function plan(width: number, height: number, { dx = 0, dy = 0, s = 1 } = {}) {
  const img = blank(width, height, 255);
  const X = (v: number) => Math.round(dx + v * s), Y = (v: number) => Math.round(dy + v * s);
  rect(img, X(60), Y(60), X(380), Y(64), 30); rect(img, X(60), Y(60), X(64), Y(300), 30);
  rect(img, X(60), Y(296), X(380), Y(300), 30); rect(img, X(376), Y(60), X(380), Y(300), 30);
  rect(img, X(200), Y(60), X(204), Y(200), 30);
  ring(img, X(290), Y(180), Math.round(60 * s), 30, Math.max(3, Math.round(4 * s)));
  return img;
}

describe("ruled notebook lines", () => {
  it("chains evenly spaced peaks and ignores a stray drawing stroke", () => {
    const peaks = [10, 40, 70, 85, 100, 130, 160, 190, 220, 250];
    expect(ruledChain(peaks, 12)).toEqual([10, 40, 70, 100, 130, 160, 190, 220, 250]);
  });

  it("finds tilted rules, removes them, and keeps the strokes drawn across and along them", () => {
    const img = notebook();
    const ruled = detectRuledLines(img);
    expect(ruled).not.toBeNull();
    expect(ruled!.spacingPx).toBeGreaterThan(27);
    expect(ruled!.spacingPx).toBeLessThan(33);
    const { image, removed } = suppressRuledLines(img, ruled!);
    expect(removed).toBeGreaterThan(0);
    // A rule pixel well away from any drawing is lifted to paper.
    const ruleY = Math.round(40 + 5 * 30 + 80 * 0.02);
    expect(lum(image, 80, ruleY)).toBeGreaterThan(220);
    // Walls and the curved room stay dark where they cross or overlap rules.
    for (let y = 90; y < 750; y += 37) expect(lum(image, 302, y)).toBeLessThan(80);
    for (let x = 130; x < 510; x += 29) expect(lum(image, x, 402)).toBeLessThan(80);
    expect(lum(image, 510, 250)).toBeLessThan(100);
    expect(lum(image, 330, 250)).toBeLessThan(100);
  });

  it("finds no rules on plain drawing paper", () => {
    expect(detectRuledLines(plan(640, 480))).toBeNull();
  });

  it("can keep the rules when asked", () => {
    const img = notebook();
    const kept = prepareSketchPhoto(img, { removeRules: false });
    const removed = prepareSketchPhoto(img);
    expect(kept.report.removedPixels).toBe(0);
    expect(removed.report.removedPixels).toBeGreaterThan(0);
  });
});

describe("duplicate photographs", () => {
  it("matches the same drawing shifted, rescaled and turned, and keeps different drawings apart", () => {
    const a = sketchFingerprint(plan(640, 480));
    const shifted = sketchFingerprint(plan(800, 600, { dx: 90, dy: 70, s: 1.3 }));
    const turned = (() => {
      const src = plan(640, 480), out = blank(480, 640, 255);
      for (let y = 0; y < 480; y++) for (let x = 0; x < 640; x++) paint(out, 479 - y, x, lum(src, x, y));
      return sketchFingerprint(out);
    })();
    const other = blank(640, 480, 255);
    rect(other, 80, 200, 560, 204, 30); rect(other, 80, 100, 84, 400, 30); ring(other, 450, 120, 40, 30);
    rect(other, 300, 300, 560, 304, 30); rect(other, 300, 300, 304, 420, 30);
    const different = sketchFingerprint(other);

    expect(fingerprintDistance(a, shifted)).toBeLessThanOrEqual(18);
    expect(fingerprintDistance(a, turned)).toBeLessThanOrEqual(18);
    expect(fingerprintDistance(a, different)).toBeGreaterThan(18);
    expect(fingerprintDistance(a, different)).toBe(fingerprintDistance(different, a));

    const matches = findDuplicates([a, different, shifted]);
    expect(matches).toContainEqual(expect.objectContaining({ index: 2, of: 0, verdict: "same_drawing" }));
    expect(matches.find((m) => m.index === 1)?.verdict).not.toBe("same_drawing");
  });
});
