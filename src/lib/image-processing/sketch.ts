import { boxBlur, grayscale, lineEnhance, lumaChannel, makeImg, paperCleanup, perspective, type Img, type Pt } from "./ops";

/**
 * Phone photographs of hand-drawn sketches: find the sheet, flatten the light, and separate
 * ruled notebook lines from the drawing. Deterministic and local; the original upload is never changed.
 */

export type PageQuad = { corners: [Pt, Pt, Pt, Pt]; coverage: number };
export type RuledStrip = { tan: number; offset: number; peaks: number[] };
export type RuledLines = {
  angleDeg: number;
  spacingPx: number;
  /** Per vertical strip: its own tilt and the line centres, in that strip's tilted-row coordinates. */
  strips: RuledStrip[];
  stripWidth: number;
  /** Darkness (0–255) of the ruled lines and of the drawing ink. */
  lineLevel: number;
  inkLevel: number;
};
export type SketchReport = {
  page: PageQuad | null;
  /** Share of the photo outside the sheet that was blanked (table, sofa, hand), 0 when none. */
  surroundingsRemoved: number;
  ruled: Omit<RuledLines, "strips"> & { lineCount: number } | null;
  removedPixels: number;
};


/**
 * The sheet of paper as a quadrilateral (TL, TR, BR, BL, normalised), when the photo also shows
 * a table, sofa or hand. Returns null when the paper already fills the frame or no sheet stands out.
 */
export function detectPage(img: Img): PageQuad | null {
  return pageWithReason(img).page;
}

/** Page detection with the grown mask and the reason for any rejection, for evaluation. */
export function pageWithReason(img: Img): { page: PageQuad | null; reason: string; mask: Uint8Array; w: number; h: number; coverage: number } {
  // Area-average to ~160 px, then a max filter: pen strokes and ruled lines vanish, leaving
  // only the paper's smooth shading and its sharp edge against a table, sofa or hand.
  const scale = Math.min(1, 160 / Math.max(img.width, img.height));
  const w = Math.max(8, Math.round(img.width * scale)), h = Math.max(8, Math.round(img.height * scale));
  const L = lumaChannel(img);
  const avg = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * img.width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / w));
      const y0 = Math.floor((y * img.height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / h));
      let sum = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { sum += L[yy * img.width + xx]; n++; }
      avg[y * w + x] = sum / n;
    }
  const b = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx));
        m = Math.max(m, avg[yy * w + xx]);
      }
      b[y * w + x] = m;
    }
  const centre: number[] = [];
  for (let y = Math.floor(h * 0.35); y < h * 0.65; y++) for (let x = Math.floor(w * 0.35); x < w * 0.65; x++) centre.push(b[y * w + x]);
  const paper = percentile(centre, 0.7);
  const floor = paper * 0.5;
  const step = Math.max(6, paper * 0.05);
  const inside = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0, size = 0;
  for (let y = Math.floor(h * 0.4); y < h * 0.6; y++)
    for (let x = Math.floor(w * 0.4); x < w * 0.6; x++) {
      const p = y * w + x;
      if (b[p] >= paper * 0.9 && !inside[p]) { inside[p] = 1; stack[top++] = p; }
    }
  while (top) {
    const p = stack[--top];
    size++;
    const x = p % w, y = (p - x) / w;
    const visit = (q: number) => {
      if (!inside[q] && b[q] > floor && Math.abs(b[q] - b[p]) < step) { inside[q] = 1; stack[top++] = q; }
    };
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (y > 0) visit(p - w);
    if (y < h - 1) visit(p + w);
  }
  const coverage = size / (w * h);
  const result = (page: PageQuad | null, reason: string) => ({ page, reason, mask: inside, w, h, coverage });
  if (coverage < 0.2) return result(null, `small sheet ${coverage.toFixed(2)}`);
  let tl = [0, 0], tr = [0, 0], br = [0, 0], bl = [0, 0];
  let sTl = Infinity, sTr = -Infinity, sBr = -Infinity, sBl = Infinity;
  for (let p = 0; p < inside.length; p++) {
    if (!inside[p]) continue;
    const x = p % w, y = (p - x) / w;
    if (x + y < sTl) { sTl = x + y; tl = [x, y]; }
    if (x + y > sBr) { sBr = x + y; br = [x, y]; }
    if (x - y > sTr) { sTr = x - y; tr = [x, y]; }
    if (x - y < sBl) { sBl = x - y; bl = [x, y]; }
  }
  const n = (p: number[]): Pt => [Math.min(1, Math.max(0, (p[0] + 0.5) / w)), Math.min(1, Math.max(0, (p[1] + 0.5) / h))];
  const corners: [Pt, Pt, Pt, Pt] = [n(tl), n(tr), n(br), n(bl)];
  // Paper that reaches (almost) every edge already fills the frame: nothing to crop.
  const margins = [Math.min(corners[0][0], corners[3][0]), Math.min(corners[0][1], corners[1][1]),
    1 - Math.max(corners[1][0], corners[2][0]), 1 - Math.max(corners[2][1], corners[3][1])];
  if (margins.filter((m) => m < 0.03).length >= 3 && coverage > 0.75) return result(null, `fills frame ${coverage.toFixed(2)}`);
  // Only accept a plausible sheet: convex, roughly right-angled, and matching the grown area.
  if (!plausibleQuad(corners)) return result(null, `implausible quad ${JSON.stringify(corners.map((c) => c.map((v) => +v.toFixed(2))))}`);
  if (Math.abs(quadArea(corners) - coverage) > 0.15) return result(null, `area mismatch ${quadArea(corners).toFixed(2)} vs ${coverage.toFixed(2)}`);
  return result({ corners, coverage }, "ok");
}

/** Paints everything outside the detected sheet white, keeping a one-cell margin of paper edge. */
export function blankSurroundings(img: Img, mask: Uint8Array, w: number, h: number): { image: Img; share: number } {
  const grown = new Uint8Array(mask);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (mask[y * w + x])
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy, xx = x + dx;
          if (yy >= 0 && yy < h && xx >= 0 && xx < w) grown[yy * w + xx] = 1;
        }
  const out = makeImg(img.width, img.height);
  out.data.set(img.data);
  let blanked = 0;
  // Bilinear mask lookup gives a soft sheet edge instead of blocky steps.
  const at = (x: number, y: number) => grown[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < img.height; y++) {
    const fy = ((y + 0.5) * h) / img.height - 0.5, y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < img.width; x++) {
      const fx = ((x + 0.5) * w) / img.width - 0.5, x0 = Math.floor(fx), tx = fx - x0;
      const keep = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
      if (keep >= 0.999) continue;
      const i = (y * img.width + x) * 4;
      for (let c = 0; c < 3; c++) out.data[i + c] = out.data[i + c] * keep + 255 * (1 - keep);
      if (keep < 0.5) blanked++;
    }
  }
  return { image: out, share: blanked / (img.width * img.height) };
}

function plausibleQuad(q: Pt[]) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
    const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]];
    const cross = u[0] * v[1] - u[1] * v[0];
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
    const angle = (Math.acos((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v) || 1)) * 180) / Math.PI;
    if (angle < 55 || angle > 125) return false;
  }
  return true;
}

function quadArea(q: Pt[]) {
  let a = 0;
  for (let i = 0; i < q.length; i++) {
    const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % q.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

function median(values: number[]) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[s.length >> 1];
}

function percentile(values: Float32Array | number[], q: number) {
  const s = Float32Array.from(values).sort();
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0;
}

/** Darkness after flattening uneven light: 0 is paper, 255 is black ink. */
function darkness(img: Img) {
  const L = lumaChannel(img);
  const r = Math.max(8, Math.round(Math.max(img.width, img.height) / 30));
  const bg = boxBlur(L, img.width, img.height, r);
  const d = new Float32Array(L.length);
  for (let p = 0; p < d.length; p++) d[p] = Math.max(0, Math.min(255, 255 - (255 * L[p]) / Math.max(bg[p], 1)));
  return d;
}

function rowProfile(d: Float32Array, w: number, h: number, tan: number, x0: number, x1: number, offset: number, rows: number) {
  const sum = new Float32Array(rows), count = new Float32Array(rows);
  for (let y = 0; y < h; y++)
    for (let x = x0; x < x1; x++) {
      const r = Math.round(y - x * tan + offset);
      if (r >= 0 && r < rows) { sum[r] += d[y * w + x]; count[r]++; }
    }
  for (let r = 0; r < rows; r++) sum[r] = count[r] ? sum[r] / count[r] : 0;
  return sum;
}

function highPass(p: Float32Array, r: number) {
  const base = boxBlur(p, p.length, 1, r);
  return p.map((v, i) => v - base[i]);
}

/** Peaks that repeat at a regular spacing: the signature of ruled paper. */
function regularPeaks(p: Float32Array, minGap: number) {
  const hp = highPass(p, Math.max(3, minGap));
  const positive = [...hp].filter((v) => v > 0);
  const floor = percentile(positive, 0.6);
  const peaks: number[] = [];
  for (let i = 1; i < hp.length - 1; i++) {
    if (hp[i] >= floor && hp[i] > 1 && hp[i] >= hp[i - 1] && hp[i] >= hp[i + 1]) {
      if (peaks.length && i - peaks[peaks.length - 1] < minGap) {
        if (hp[i] > hp[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = i;
      } else peaks.push(i);
    }
  }
  return peaks;
}

/**
 * The longest run of peaks whose spacing changes smoothly: ruled lines under perspective.
 * Drawing strokes between rules break the rhythm and are left out; one rule hidden by the
 * drawing is bridged as a double gap.
 */
export function ruledChain(peaks: number[], minGap: number): number[] {
  const n = peaks.length;
  const ok = (prev: number, gap: number) => {
    const r = gap / prev;
    return (r >= 0.82 && r <= 1.22) || (r >= 1.7 && r <= 2.35) || (r >= 0.42 && r <= 0.6);
  };
  // best[j][i]: longest chain ending with the link j → i.
  const best: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  const from: number[][] = Array.from({ length: n }, () => new Array(n).fill(-1));
  let top = 0, end: [number, number] | null = null;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < i; j++) {
      const gap = peaks[i] - peaks[j];
      if (gap < minGap * 1.5) continue;
      best[j][i] = 2;
      for (let k = 0; k < j; k++) {
        if (!best[k][j]) continue;
        const unit = (peaks[j] - peaks[k]) / ((peaks[j] - peaks[k]) > 1.7 * gap ? 2 : 1);
        if (ok(unit, gap) && best[k][j] + 1 > best[j][i]) { best[j][i] = best[k][j] + 1; from[j][i] = k; }
      }
      if (best[j][i] > top) { top = best[j][i]; end = [j, i]; }
    }
  if (!end) return [];
  const chain = [peaks[end[1]]];
  let [j, i] = end;
  while (j >= 0) {
    chain.push(peaks[j]);
    const k = from[j][i];
    i = j;
    j = k;
  }
  return chain.reverse();
}

/**
 * Finds ruled notebook lines: near-horizontal, evenly spaced, fainter than the drawing ink.
 * Works on the sheet as photographed, tolerating a tilt of up to ±12°.
 */
export function detectRuledLines(img: Img): RuledLines | null {
  const { width: w, height: h } = img;
  if (w < 40 || h < 40) return null;
  const d = darkness(img);
  const minGap = Math.max(4, Math.round(h / 120));
  // Each vertical strip gets its own tilt: phone perspective fans ruled lines across the page.
  const count = Math.max(4, Math.min(16, Math.round(w / 90)));
  const stripWidth = Math.ceil(w / count);
  const strips: RuledStrip[] = [];
  const spacings: number[] = [];
  const angles: number[] = [];
  for (let s = 0; s < count; s++) {
    const x0 = s * stripWidth, x1 = Math.min(w, (s + 1) * stripWidth);
    const profileAt = (deg: number) => {
      const tan = Math.tan((deg * Math.PI) / 180);
      const offset = Math.max(0, x1 * tan);
      const rows = Math.ceil(h + Math.abs(x1 * tan)) + 1;
      return { tan, offset, profile: rowProfile(d, w, h, tan, x0, x1, offset, rows) };
    };
    const energy = (p: Float32Array) => { let e = 0; for (const v of highPass(p, minGap)) e += v * v; return e; };
    let best = 0, bestE = -1;
    for (let deg = -15; deg <= 15; deg += 1.5) { const e = energy(profileAt(deg).profile); if (e > bestE) { bestE = e; best = deg; } }
    for (let deg = best - 1.2; deg <= best + 1.2; deg += 0.3) { const e = energy(profileAt(deg).profile); if (e > bestE) { bestE = e; best = deg; } }
    const { tan, offset, profile } = profileAt(best);
    const chain = ruledChain(regularPeaks(profile, minGap), minGap);
    const spacing = median(chain.slice(1).map((p, i) => p - chain[i]));
    if (chain.length >= 8) {
      strips.push({ tan, offset, peaks: chain });
      spacings.push(spacing);
      angles.push(best);
    } else strips.push({ tan, offset, peaks: [] });
  }
  const usable = strips.filter((strip) => strip.peaks.length).length;
  if (usable < Math.ceil(count / 3)) return null;
  // Strips hidden by the drawing borrow their nearest neighbour's lines.
  for (let s = 0; s < strips.length; s++) {
    if (strips[s].peaks.length) continue;
    for (let k = 1; k < strips.length; k++) {
      const near = strips[s - k]?.peaks.length ? strips[s - k] : strips[s + k]?.peaks.length ? strips[s + k] : null;
      if (near) { strips[s] = { ...near, peaks: [...near.peaks] }; break; }
    }
  }
  const spacingPx = median(spacings);
  const onLine: number[] = [];
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const strip = strips[Math.min(strips.length - 1, Math.floor(x / stripWidth))];
      const r = y - x * strip.tan + strip.offset;
      if (strip.peaks.some((p) => Math.abs(p - r) <= 0.5)) onLine.push(d[y * w + x]);
    }
  const lineLevel = percentile(onLine, 0.75);
  const inkLevel = percentile(d.filter((v) => v > lineLevel), 0.9);
  return { angleDeg: Math.round(median(angles) * 10) / 10, spacingPx, strips, stripWidth, lineLevel, inkLevel };
}

/**
 * Removes ruled lines without removing drawing: only pixels on a detected rule that are no darker
 * than the rule itself are lifted to paper, and strokes crossing a rule are kept.
 */
export function suppressRuledLines(img: Img, ruled: RuledLines): { image: Img; removed: number } {
  const { width: w, height: h } = img;
  const d = darkness(img);
  const out = makeImg(w, h);
  out.data.set(img.data);
  const band = Math.max(1.5, ruled.spacingPx * 0.12);
  const margin = Math.max(14, (ruled.inkLevel - ruled.lineLevel) * 0.3);
  const reach = Math.ceil(band) + 2;
  const strips = ruled.strips;
  const stripOf = (x: number) => Math.min(strips.length - 1, Math.floor(x / ruled.stripWidth));
  // How dark each rule is within each strip: light and pen pressure vary across a phone photo,
  // so a stroke is judged against the rule it sits on, not one page-wide level.
  const levels = strips.map((strip, s) => {
    const samples = strip.peaks.map(() => [] as number[]);
    for (let x = s * ruled.stripWidth; x < Math.min(w, (s + 1) * ruled.stripWidth); x++)
      strip.peaks.forEach((q, k) => {
        // The fitted rule can sit a pixel off a bent page's real line: take the rule's core.
        const y = Math.round(q - strip.offset + x * strip.tan);
        if (y >= 1 && y < h - 1) samples[k].push(Math.max(d[(y - 1) * w + x], d[y * w + x], d[(y + 1) * w + x]));
      });
    return samples.map((v) => (v.length ? percentile(v, 0.4) : ruled.lineLevel));
  });
  // Row lookup per strip: tilted row → index of the rule it lies on, or -1.
  const lookup = strips.map((strip) => {
    const rows = Math.ceil(h + Math.abs(w * strip.tan) + strip.offset) + 2;
    const table = new Int16Array(rows).fill(-1);
    strip.peaks.forEach((q, k) => {
      for (let r = Math.ceil(q - band); r <= Math.floor(q + band); r++) if (r >= 0 && r < rows) table[r] = k;
    });
    return table;
  });
  let removed = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (d[p] < 6) continue;
      const s = stripOf(x);
      let limit = -1;
      for (const t of [s, s - 1, s + 1]) {
        const strip = strips[t];
        if (!strip) continue;
        const k = lookup[t][Math.round(y - x * strip.tan + strip.offset)] ?? -1;
        if (k >= 0) { limit = Math.min(levels[t][k] + margin, ruled.lineLevel + 2 * margin); break; }
      }
      if (limit < 0 || d[p] > limit) continue;
      // A pen stroke crossing the rule continues above and below it: keep it.
      const above = y - reach >= 0 ? d[(y - reach) * w + x] : 0;
      const below = y + reach < h ? d[(y + reach) * w + x] : 0;
      if (above > limit && below > limit) continue;
      const i = p * 4;
      out.data[i] = out.data[i + 1] = out.data[i + 2] = 255;
      removed++;
    }
  return { image: out, removed };
}

/** Full local preparation of a sketch photograph. The result is a separate asset; the upload is kept. */
export function prepareSketchPhoto(img: Img, { removeRules = true }: { removeRules?: boolean } = {}): { image: Img; report: SketchReport } {
  const found = pageWithReason(img);
  const page = found.page;
  let surroundingsRemoved = 0;
  let work = img;
  if (page) work = perspective(img, page.corners);
  else if (found.coverage >= 0.3 && found.coverage < 0.97) {
    // The sheet runs off the frame: nothing to straighten, but the sofa or hand can still go.
    const blank = blankSurroundings(img, found.mask, found.w, found.h);
    work = blank.image;
    surroundingsRemoved = blank.share;
  }
  const ruled = detectRuledLines(work);
  let removed = 0;
  if (ruled && removeRules) {
    const result = suppressRuledLines(work, ruled);
    work = result.image;
    removed = result.removed;
  }
  const image = lineEnhance(paperCleanup(grayscale(work), 0.7), 0.6);
  const { strips, ...rest } = ruled ?? { strips: [] as RuledStrip[] };
  return {
    image,
    report: {
      page,
      surroundingsRemoved: Math.round(surroundingsRemoved * 100) / 100,
      ruled: ruled ? { ...(rest as Omit<RuledLines, "strips">), lineCount: median((strips as RuledStrip[]).map((strip) => strip.peaks.length)) } : null,
      removedPixels: removed,
    },
  };
}

// --- duplicate photographs -------------------------------------------------------------------

/**
 * 64-bit perceptual hash of the drawing itself (4 rotations). Pass the prepared sheet: the hash
 * is taken over the ink's extent, so framing, sofa edges and zoom do not change it.
 */
export function sketchFingerprint(prepared: Img): string[] {
  const d = darkness(prepared);
  const { width: w, height: h } = prepared;
  const xs: number[] = [], ys: number[] = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[y * w + x] > 90) { xs.push(x); ys.push(y); }
  const X0 = xs.length ? percentile(xs, 0.02) : 0, X1 = xs.length ? percentile(xs, 0.98) : w - 1;
  const Y0 = ys.length ? percentile(ys, 0.02) : 0, Y1 = ys.length ? percentile(ys, 0.98) : h - 1;
  const bw = Math.max(1, X1 - X0), bh = Math.max(1, Y1 - Y0);
  const N = 32;
  const small = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let sum = 0, n = 0;
      const x0 = Math.floor(X0 + (x * bw) / N), x1 = Math.max(x0 + 1, Math.floor(X0 + ((x + 1) * bw) / N));
      const y0 = Math.floor(Y0 + (y * bh) / N), y1 = Math.max(y0 + 1, Math.floor(Y0 + ((y + 1) * bh) / N));
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { sum += d[yy * w + xx]; n++; }
      small[y * N + x] = n ? sum / n : 0;
    }
  const rotations: string[] = [];
  let grid = small;
  for (let k = 0; k < 4; k++) {
    rotations.push(phash(grid, N));
    const next = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) next[x * N + (N - 1 - y)] = grid[y * N + x];
    grid = next;
  }
  return rotations;
}

function phash(g: Float32Array, N: number) {
  const K = 8, coef: number[] = [];
  for (let v = 0; v < K; v++)
    for (let u = 0; u < K; u++) {
      let s = 0;
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++)
          s += g[y * N + x] * Math.cos(((2 * x + 1) * u * Math.PI) / (2 * N)) * Math.cos(((2 * y + 1) * v * Math.PI) / (2 * N));
      coef.push(s);
    }
  const m = median(coef.slice(1));
  return coef.map((c) => (c > m ? "1" : "0")).join("");
}

export function fingerprintDistance(a: string[], b: string[]) {
  // Each print holds the hash in four rotations; compare every rotation of one with the upright of the other, both ways.
  const hamming = (x: string, y: string) => { let d = 0; for (let i = 0; i < 64; i++) if (x[i] !== y[i]) d++; return d; };
  return Math.min(...a.map((r) => hamming(r, b[0])), ...b.map((r) => hamming(r, a[0])));
}

export type DuplicateMatch = { index: number; of: number; distance: number; verdict: "same_drawing" | "similar" };

/**
 * Pairs of references that look like photographs of the same drawing. They are reported, never
 * discarded: a second photo can still show a corner or label the first one cut off.
 */
export function findDuplicates(prints: string[][]): DuplicateMatch[] {
  const out: DuplicateMatch[] = [];
  for (let i = 1; i < prints.length; i++) {
    let best: DuplicateMatch | null = null;
    for (let j = 0; j < i; j++) {
      const distance = fingerprintDistance(prints[i], prints[j]);
      if (distance <= 21 && (!best || distance < best.distance))
        best = { index: i, of: j, distance, verdict: distance <= 18 ? "same_drawing" : "similar" };
    }
    if (best) out.push(best);
  }
  return out;
}
