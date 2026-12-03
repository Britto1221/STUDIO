import type { Region, Transform } from "@/lib/vision/schemas";

/**
 * Deterministic image operations on plain RGBA buffers (ImageData-compatible), so they run
 * unchanged in a Web Worker, on the main thread, or in node tests. Every op returns a new image;
 * the source is never mutated. Coordinates in transforms are normalised to the op's input image.
 */
export type Img = { data: Uint8ClampedArray; width: number; height: number };
export type Pt = [number, number];
export type Mat3 = number[]; // row-major 3x3

export function makeImg(width: number, height: number, fill = 255): Img {
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(fill);
  return { data, width, height };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

/** Bilinear sample at continuous pixel coords (pixel i spans i..i+1, centre i+0.5). White outside. */
function sampleInto(src: Img, x: number, y: number, out: Uint8ClampedArray, o: number) {
  const { width: w, height: h, data } = src;
  if (x < 0 || y < 0 || x > w || y > h) {
    out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 255;
    return;
  }
  const fx = clamp(x - 0.5, 0, w - 1);
  const fy = clamp(y - 0.5, 0, h - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1);
  const ax = fx - x0, ay = fy - y0;
  const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
  for (let c = 0; c < 4; c++) {
    const top = data[i00 + c] + (data[i10 + c] - data[i00 + c]) * ax;
    const bot = data[i01 + c] + (data[i11 + c] - data[i01 + c]) * ax;
    out[o + c] = top + (bot - top) * ay;
  }
}

// --- geometry of geometric ops (shared by pixel ops and annotation mapping) -------------------

const snap = (v: number) => (Math.abs(v) < 1e-9 ? 0 : v);

export function rotatedSize(w: number, h: number, degrees: number) {
  const t = (degrees * Math.PI) / 180;
  const c = Math.abs(snap(Math.cos(t))), s = Math.abs(snap(Math.sin(t)));
  return { width: Math.max(1, Math.round(w * c + h * s)), height: Math.max(1, Math.round(w * s + h * c)) };
}

export function cropRect(w: number, h: number, r: Region) {
  const x = clamp(Math.round(r.x * w), 0, w - 1);
  const y = clamp(Math.round(r.y * h), 0, h - 1);
  return { x, y, width: clamp(Math.round(r.w * w), 1, w - x), height: clamp(Math.round(r.h * h), 1, h - y) };
}

/** Output size of a perspective correction: longest opposite edges of the quad (TL, TR, BR, BL). */
export function perspectiveSize(w: number, h: number, corners: Pt[]) {
  const p = corners.map(([u, v]) => [u * w, v * h] as Pt);
  const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  return {
    width: Math.max(1, Math.round(Math.max(d(p[0], p[1]), d(p[3], p[2])))),
    height: Math.max(1, Math.round(Math.max(d(p[0], p[3]), d(p[1], p[2])))),
  };
}

/** Solve the 3x3 homography (h22 = 1) mapping 4 src points onto 4 dst points (8x8 Gaussian elimination). */
export function solveHomography(src: Pt[], dst: Pt[]): Mat3 {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u]);
    A.push([0, 0, 0, x, y, 1, -x * v, -y * v, v]);
  }
  for (let col = 0; col < 8; col++) {
    let piv = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < 1e-12) throw new Error("Degenerate quadrilateral: corners are collinear or repeated");
    [A[col], A[piv]] = [A[piv], A[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const f = A[r][col] / A[col][col];
      if (f) for (let k = col; k < 9; k++) A[r][k] -= f * A[col][k];
    }
  }
  const h = A.map((row, i) => row[8] / row[i]);
  return [...h, 1];
}

export function applyHomography(H: Mat3, x: number, y: number): Pt {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

// --- geometric ops ------------------------------------------------------------------------------

/** Rotate clockwise by `degrees`, expanding the canvas; new area is paper white. */
export function rotate(src: Img, degrees: number): Img {
  const { width: W, height: H } = rotatedSize(src.width, src.height, degrees);
  const out = makeImg(W, H);
  const t = (degrees * Math.PI) / 180;
  const c = snap(Math.cos(t)), s = snap(Math.sin(t));
  const cx = src.width / 2, cy = src.height / 2;
  for (let Y = 0; Y < H; Y++) {
    const dy = Y + 0.5 - H / 2;
    for (let X = 0; X < W; X++) {
      const dx = X + 0.5 - W / 2;
      sampleInto(src, cx + dx * c + dy * s, cy - dx * s + dy * c, out.data, (Y * W + X) * 4);
    }
  }
  return out;
}

export function crop(src: Img, region: Region): Img {
  const r = cropRect(src.width, src.height, region);
  const out = makeImg(r.width, r.height);
  for (let y = 0; y < r.height; y++) {
    const start = ((r.y + y) * src.width + r.x) * 4;
    out.data.set(src.data.subarray(start, start + r.width * 4), y * r.width * 4);
  }
  return out;
}

/** Rectify the quad (TL, TR, BR, BL, normalised) to a rectangle by inverse mapping + bilinear sampling. */
export function perspective(src: Img, corners: Pt[]): Img {
  const { width: W, height: H } = perspectiveSize(src.width, src.height, corners);
  const quad = corners.map(([u, v]) => [u * src.width, v * src.height] as Pt);
  const M = solveHomography([[0, 0], [W, 0], [W, H], [0, H]], quad);
  const out = makeImg(W, H);
  for (let Y = 0; Y < H; Y++)
    for (let X = 0; X < W; X++) {
      const [x, y] = applyHomography(M, X + 0.5, Y + 0.5);
      sampleInto(src, x, y, out.data, (Y * W + X) * 4);
    }
  return out;
}

// --- tonal ops ----------------------------------------------------------------------------------

function mapRgb(src: Img, fn: (d: Uint8ClampedArray, i: number, o: Uint8ClampedArray) => void): Img {
  const out = { data: new Uint8ClampedArray(src.data.length), width: src.width, height: src.height };
  for (let i = 0; i < src.data.length; i += 4) {
    fn(src.data, i, out.data);
    out.data[i + 3] = src.data[i + 3];
  }
  return out;
}

export function brightnessContrast(src: Img, brightness: number, contrast: number): Img {
  const C = contrast * 2.55;
  const f = (259 * (C + 255)) / (255 * (259 - C));
  const b = brightness * 2.55;
  return mapRgb(src, (d, i, o) => {
    for (let c = 0; c < 3; c++) o[i + c] = f * (d[i + c] - 128) + 128 + b;
  });
}

export function grayscale(src: Img): Img {
  return mapRgb(src, (d, i, o) => {
    o[i] = o[i + 1] = o[i + 2] = luma(d, i);
  });
}

export function threshold(src: Img, level: number): Img {
  return mapRgb(src, (d, i, o) => {
    o[i] = o[i + 1] = o[i + 2] = luma(d, i) >= level ? 255 : 0;
  });
}

export function lumaChannel(src: Img): Float32Array {
  const out = new Float32Array(src.width * src.height);
  for (let p = 0; p < out.length; p++) out[p] = luma(src.data, p * 4);
  return out;
}

/** Box blur of a single channel via an integral image: O(1) per pixel for any radius. */
export function boxBlur(ch: Float32Array, w: number, h: number, r: number): Float32Array {
  const W = w + 1;
  const S = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += ch[y * w + x];
      S[(y + 1) * W + x + 1] = S[y * W + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const sum = S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0];
      out[y * w + x] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** Unsharp mask on luminance, added back to every channel so colour is kept. */
export function lineEnhance(src: Img, amount: number): Img {
  const L = lumaChannel(src);
  const r = Math.max(1, Math.round(Math.max(src.width, src.height) / 800));
  const B = boxBlur(L, src.width, src.height, r);
  return mapRgb(src, (d, i, o) => {
    const detail = amount * (L[i >> 2] - B[i >> 2]);
    for (let c = 0; c < 3; c++) o[i + c] = d[i + c] + detail;
  });
}

/** Divide by a large-blur background estimate (flattens shadows/yellowing), then lift paper to white. */
export function paperCleanup(src: Img, strength: number): Img {
  const s = clamp(strength, 0, 1);
  const L = lumaChannel(src);
  const r = Math.max(8, Math.round(Math.max(src.width, src.height) / 30));
  const bg = boxBlur(L, src.width, src.height, r);
  const white = 255 - 60 * s;
  return mapRgb(src, (d, i, o) => {
    const gain = 255 / Math.max(bg[i >> 2], 1);
    for (let c = 0; c < 3; c++) {
      const v = d[i + c] + (Math.min(255, d[i + c] * gain) - d[i + c]) * s;
      o[i + c] = (v * 255) / white;
    }
  });
}

/** Median filter (square window of radius r) using Huang's sliding histogram, per RGB channel. */
export function denoise(src: Img, r: number): Img {
  const { width: w, height: h, data } = src;
  const out = { data: new Uint8ClampedArray(data.length), width: w, height: h };
  const n = (2 * r + 1) ** 2, half = n >> 1;
  const hist = [new Int32Array(256), new Int32Array(256), new Int32Array(256)];
  const col = (x: number) => clamp(x, 0, w - 1);
  const row = (y: number) => clamp(y, 0, h - 1);
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) hist[c].fill(0);
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const i = (row(y + dy) * w + col(dx)) * 4;
        for (let c = 0; c < 3; c++) hist[c][data[i + c]]++;
      }
    const med = [0, 0, 0], lt = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      let acc = 0, m = 0;
      while (acc + hist[c][m] <= half) acc += hist[c][m++];
      med[c] = m;
      lt[c] = acc;
    }
    for (let x = 0; x < w; x++) {
      if (x > 0) {
        const xo = col(x - r - 1), xi = col(x + r);
        for (let dy = -r; dy <= r; dy++) {
          const yy = row(y + dy) * w;
          const io = (yy + xo) * 4, ii = (yy + xi) * 4;
          for (let c = 0; c < 3; c++) {
            const vo = data[io + c], vi = data[ii + c];
            hist[c][vo]--;
            if (vo < med[c]) lt[c]--;
            hist[c][vi]++;
            if (vi < med[c]) lt[c]++;
          }
        }
        for (let c = 0; c < 3; c++) {
          const H = hist[c];
          let m = med[c], l = lt[c];
          while (l > half) l -= H[--m];
          while (l + H[m] <= half) l += H[m++];
          med[c] = m;
          lt[c] = l;
        }
      }
      const o = (y * w + x) * 4;
      out.data[o] = med[0];
      out.data[o + 1] = med[1];
      out.data[o + 2] = med[2];
      out.data[o + 3] = data[o + 3];
    }
  }
  return out;
}

// --- pipeline -----------------------------------------------------------------------------------

export function applyTransform(img: Img, t: Transform): Img {
  switch (t.op) {
    case "rotate": return t.degrees % 360 === 0 ? img : rotate(img, t.degrees);
    case "crop": return crop(img, t.region);
    case "perspective": return perspective(img, t.corners);
    case "brightness_contrast": return brightnessContrast(img, t.brightness, t.contrast);
    case "grayscale": return grayscale(img);
    case "threshold": return threshold(img, t.level);
    case "line_enhance": return lineEnhance(img, t.amount);
    case "paper_cleanup": return paperCleanup(img, t.strength);
    case "denoise": return denoise(img, t.radius);
  }
}

/** Run the ordered list from the untouched source (non-destructive editing). */
export function runPipeline(src: Img, transforms: Transform[]): Img {
  return transforms.reduce(applyTransform, src);
}

export const isGeometric = (t: Transform) => t.op === "rotate" || t.op === "crop" || t.op === "perspective";

/**
 * Map normalised points on the source through the geometric transforms so annotations stay
 * registered with the processed image. Returns normalised points on the output (unclamped).
 */
export function mapPoints(points: Pt[], transforms: Transform[], width: number, height: number): Pt[] {
  let pts = points.map(([u, v]) => [u * width, v * height] as Pt);
  let w = width, h = height;
  for (const t of transforms) {
    if (t.op === "rotate") {
      if (t.degrees % 360 === 0) continue;
      const size = rotatedSize(w, h, t.degrees);
      const a = (t.degrees * Math.PI) / 180, c = snap(Math.cos(a)), s = snap(Math.sin(a));
      pts = pts.map(([x, y]) => {
        const dx = x - w / 2, dy = y - h / 2;
        return [dx * c - dy * s + size.width / 2, dx * s + dy * c + size.height / 2];
      });
      ({ width: w, height: h } = size);
    } else if (t.op === "crop") {
      const r = cropRect(w, h, t.region);
      pts = pts.map(([x, y]) => [x - r.x, y - r.y]);
      ({ width: w, height: h } = r);
    } else if (t.op === "perspective") {
      const size = perspectiveSize(w, h, t.corners);
      const quad = t.corners.map(([u, v]) => [u * w, v * h] as Pt);
      const M = solveHomography(quad, [[0, 0], [size.width, 0], [size.width, size.height], [0, size.height]]);
      pts = pts.map(([x, y]) => applyHomography(M, x, y));
      ({ width: w, height: h } = size);
    }
  }
  return pts.map(([x, y]) => [x / w, y / h]);
}

/** Output pixel size after the geometric transforms. */
export function outputSize(transforms: Transform[], width: number, height: number) {
  let w = width, h = height;
  for (const t of transforms) {
    if (t.op === "rotate" && t.degrees % 360 !== 0) ({ width: w, height: h } = rotatedSize(w, h, t.degrees));
    else if (t.op === "crop") ({ width: w, height: h } = cropRect(w, h, t.region));
    else if (t.op === "perspective") ({ width: w, height: h } = perspectiveSize(w, h, t.corners));
  }
  return { width: w, height: h };
}

/** Heuristic: mostly near-white, low-saturation pixels = line drawing (store as PNG). */
export function looksLikeLineDrawing(img: Img): boolean {
  const step = Math.max(1, Math.floor((img.width * img.height) / 20000));
  let light = 0, colour = 0, n = 0;
  for (let p = 0; p < img.width * img.height; p += step, n++) {
    const i = p * 4, d = img.data;
    if (luma(d, i) > 215) light++;
    if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 40) colour++;
  }
  return light / n > 0.6 && colour / n < 0.1;
}

// --- DOM helpers (browser only; not used in tests) -----------------------------------------------

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

export function sourceToImg(source: CanvasImageSource & { width: number; height: number }, maxEdge = Infinity): Img {
  const k = Math.min(1, maxEdge / Math.max(source.width, source.height));
  const w = Math.max(1, Math.round(source.width * k)), h = Math.max(1, Math.round(source.height * k));
  const ctx = makeCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export function imgToCanvas(img: Img, canvas = makeCanvas(img.width, img.height)): HTMLCanvasElement {
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), type, quality),
  );
}

/** Synchronous, in-thread. Prefer `runPipelineAsync` (worker) for large images. */
export function applyTransforms(source: ImageBitmap | HTMLCanvasElement, transforms: Transform[]): HTMLCanvasElement {
  return imgToCanvas(runPipeline(sourceToImg(source), transforms));
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = url;
  });
}
