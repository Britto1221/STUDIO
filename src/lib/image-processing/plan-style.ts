import type { Annotation } from "@/lib/vision/schemas";
import { maskCoverage } from "./masks";
import { looksLikeLineDrawing, type Img } from "./ops";
import type { ImageKind } from "./structural-plan";

export const PLAN_STYLES = {
  photorealistic: "Photorealistic rendered floor plan",
  watercolour: "Architectural watercolour",
  earthy_minimal: "Earthy minimal",
  monochrome: "Monochrome",
  competition: "Professional competition drawing",
  pencil_ink: "Pencil and ink",
  material_textured: "Material-textured plan",
  landscape: "Landscape-rendered site plan",
} as const;

export type PlanStyle = keyof typeof PLAN_STYLES;

type Colour = [number, number, number];
type Surface = { colour: Colour; grain: number; wash: number; shadow: number; pattern?: "wood" | "pencil" };

const surfaces: Record<PlanStyle, Surface> = {
  photorealistic: { colour: [228, 217, 200], grain: 5, wash: 4, shadow: 14 },
  watercolour: { colour: [220, 231, 225], grain: 4, wash: 12, shadow: 0 },
  earthy_minimal: { colour: [231, 220, 202], grain: 0, wash: 0, shadow: 6 },
  monochrome: { colour: [229, 229, 229], grain: 0, wash: 0, shadow: 5 },
  competition: { colour: [219, 228, 239], grain: 0, wash: 0, shadow: 3 },
  pencil_ink: { colour: [237, 232, 223], grain: 6, wash: 0, shadow: 0, pattern: "pencil" },
  material_textured: { colour: [223, 216, 204], grain: 10, wash: 5, shadow: 8 },
  landscape: { colour: [218, 230, 207], grain: 8, wash: 6, shadow: 7 },
};

const materialSurfaces: { match: RegExp; colour: Colour; pattern?: Surface["pattern"] }[] = [
  { match: /\b(?:oak|wood|timber|bamboo)\b/i, colour: [229, 209, 183], pattern: "wood" },
  { match: /\b(?:slate|stone|marble|granite|limestone|travertine|gravel)\b/i, colour: [214, 213, 204] },
  { match: /\b(?:ceramic|tile|tiles|porcelain|terrazzo)\b/i, colour: [228, 221, 210] },
  { match: /\b(?:concrete|cement)\b/i, colour: [216, 215, 210] },
  { match: /\b(?:grass|lawn|groundcover|meadow)\b/i, colour: [209, 226, 194] },
];

export function supportsPlanStyling(kind: ImageKind) {
  return kind === "floor_plan" || kind === "site_plan" || kind === "landscape_layout";
}

/** Select closed paper components, dropping the exterior, borders, large page fields and small symbols. */
export function inferPlanRegions(image: Img, linework: Img): Uint8Array | undefined {
  const { width, height, data } = image;
  if (linework.width !== width || linework.height !== height || !looksLikeLineDrawing(image)) return;
  const size = width * height;
  // 0 = unvisited paper, 255 = ink or excluded paper, other values are candidate labels.
  const regions = new Uint8Array(size);
  let ink = 0;
  for (let p = 0; p < size; p++) {
    const i = p * 4;
    if (linework.data[i] === 0 || Math.max(data[i], data[i + 1], data[i + 2]) < 220) {
      regions[p] = 255;
      ink++;
    }
  }
  if (ink < size * 0.001 || ink > size * 0.4) return;

  const queue = new Int32Array(size);
  let length = 0;
  const candidates: { left: number; right: number; top: number; bottom: number }[] = [];
  const minArea = Math.max(32, size * 0.005);
  const minSpan = Math.max(5, Math.min(width, height) * 0.045);
  const inset = Math.max(1, Math.round(Math.min(width, height) * 0.015));
  function enqueue(p: number) {
    if (regions[p] !== 0) return;
    regions[p] = 255;
    queue[length++] = p;
  }
  for (let start = 0; start < size; start++) {
    if (regions[start] !== 0) continue;
    length = 0;
    enqueue(start);
    let left = width, right = 0, top = height, bottom = 0;
    for (let read = 0; read < length; read++) {
      const p = queue[read];
      const x = p % width, y = Math.floor(p / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x > 0) enqueue(p - 1);
      if (x < width - 1) enqueue(p + 1);
      if (y > 0) enqueue(p - width);
      if (y < height - 1) enqueue(p + width);
    }
    const across = right - left + 1, down = bottom - top + 1;
    const enclosed = left >= inset && right < width - inset && top >= inset && bottom < height - inset;
    // ponytail: geometric confidence gates only. Open rooms and irregular sites need an editable region.
    if (!enclosed || length < minArea || length > size * 0.45 || across < minSpan || down < minSpan ||
      length < across * down * 0.5) continue;
    candidates.push({ left, right, top, bottom });
    for (let i = 0; i < length; i++) regions[queue[i]] = candidates.length;
  }
  if (!candidates.length) return;
  const coverage = new Uint8Array(256);
  candidates.forEach(({ left, right, top, bottom }, i) => {
    // An enclosure within a candidate can be furniture or a fixture. Keep its source interior.
    const nested = candidates.some((outer) => left > outer.left && right < outer.right && top > outer.top && bottom < outer.bottom);
    coverage[i + 1] = nested ? 0 : 1;
  });
  for (let p = 0; p < size; p++) regions[p] = coverage[regions[p]];
  return regions;
}

function planSurface(style: PlanStyle, materialHint: string): Surface {
  const surface = surfaces[style];
  if (style !== "photorealistic" && style !== "material_textured" && style !== "landscape") return surface;
  // A single clear material can inform the palette. Mixed hints don't establish where each material belongs.
  const materials = materialSurfaces.filter(({ match }) => match.test(materialHint));
  if (materials.length !== 1) return surface;
  return { ...surface, colour: materials[0].colour, pattern: materials[0].pattern };
}

/** Composite only near-white paper, at the same coordinates and dimensions as the source. */
export function stylePlanPixels(image: Img, style: PlanStyle, options: {
  automaticRegions?: Uint8Array;
  annotations?: Annotation[];
  materialHint?: string;
} = {}): Img | undefined {
  const { width, height, data } = image;
  const { automaticRegions, annotations = [], materialHint = "" } = options;
  // A model-suggested rectangle is not a user-drawn isolation mask.
  const edits = annotations.filter(({ id, intent, elementId }) => intent === "modify" && !elementId && !id.startsWith("text-"));
  const editable = edits.length ? maskCoverage(edits, width, height, "modify") : undefined;
  const target = editable ?? automaticRegions;
  if (!target) return;
  const preserve = annotations.some(({ intent }) => intent === "preserve")
    ? maskCoverage(annotations, width, height, "preserve") : undefined;
  const { colour, grain, wash, shadow, pattern } = planSurface(style, materialHint);
  const output = data.slice();
  const shadowRadius = Math.min(6, Math.max(1, Math.round(Math.max(width, height) / 240)));
  let changed = false;
  const isInk = (p: number) => Math.max(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]) < 220;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x, i = p * 4;
      if (!target[p] || preserve?.[p] || data[i + 3] !== 255 ||
        Math.min(data[i], data[i + 1], data[i + 2]) < 252) continue;

      const noise = ((Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)) >>> 24) / 255 - 0.5;
      const tone = noise * grain + (wash ? wash * (Math.sin(x / 23 + Math.sin(y / 17)) + Math.sin(y / 31)) / 2 : 0);
      const texture = pattern === "wood" ? Math.sin(y * 1.7 + Math.sin(x / 41)) * 4 :
        pattern === "pencil" && (x + y) % 6 === 0 ? -7 : 0;
      let shade = 0;
      for (let d = 1; shadow && d <= shadowRadius; d++) {
        if ((x >= d && isInk(p - d)) || (y >= d && isInk(p - d * width))) {
          shade = shadow * (shadowRadius + 1 - d) / shadowRadius;
          break;
        }
      }
      for (let channel = 0; channel < 3; channel++) output[i + channel] = colour[channel] + tone + texture - shade;
      changed = true;
    }
  }
  if (changed) return { width, height, data: output };
}
