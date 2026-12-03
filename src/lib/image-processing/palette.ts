import type { Img } from "./ops";

export type Swatch = { hex: string; ratio: number };

const hex = (v: number[]) => "#" + v.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");

/**
 * Dominant colours by k-means on a sampled subset (deterministic farthest-point init).
 * Returns swatches sorted by share of sampled pixels; ratios sum to 1.
 */
export function extractPalette(img: Img, k = 6, maxSamples = 8000): Swatch[] {
  const total = img.width * img.height;
  const step = Math.max(1, Math.floor(total / maxSamples));
  const px: number[][] = [];
  for (let p = 0; p < total; p += step) {
    const i = p * 4;
    if (img.data[i + 3] >= 128) px.push([img.data[i], img.data[i + 1], img.data[i + 2]]);
  }
  if (px.length === 0) return [];
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

  const centres: number[][] = [px[Math.floor(px.length / 2)].slice()];
  const nearest = px.map((p) => d2(p, centres[0]));
  while (centres.length < k) {
    let best = -1, bi = 0;
    for (let i = 0; i < px.length; i++) {
      if (nearest[i] <= best) continue;
      best = nearest[i];
      bi = i;
    }
    if (best <= 0) break; // fewer distinct colours than k
    centres.push(px[bi].slice());
    for (let i = 0; i < px.length; i++) nearest[i] = Math.min(nearest[i], d2(px[i], px[bi]));
  }

  const label = new Int32Array(px.length);
  for (let iter = 0; iter < 12; iter++) {
    const sum = centres.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < px.length; i++) {
      let best = Infinity, bj = 0;
      for (let j = 0; j < centres.length; j++) {
        const d = d2(px[i], centres[j]);
        if (d < best) {
          best = d;
          bj = j;
        }
      }
      label[i] = bj;
      const s = sum[bj];
      s[0] += px[i][0];
      s[1] += px[i][1];
      s[2] += px[i][2];
      s[3]++;
    }
    centres.forEach((c, j) => {
      if (sum[j][3]) for (let ch = 0; ch < 3; ch++) c[ch] = sum[j][ch] / sum[j][3];
    });
  }
  const counts = centres.map(() => 0);
  for (const l of label) counts[l]++;
  return centres
    .map((c, j) => ({ hex: hex(c), ratio: counts[j] / px.length }))
    .filter((s) => s.ratio > 0)
    .sort((a, b) => b.ratio - a.ratio);
}
