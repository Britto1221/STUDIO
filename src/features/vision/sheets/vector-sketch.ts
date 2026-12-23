import type { Geometry } from "@/lib/vision/schemas";
import { convertGeometry } from "@/lib/geometry/units";
import type { ReferenceView, SectionPlane } from "@/lib/geometry/camera-views";
import { buildVectorDrawingScene } from "./vector-projection";
import { SKETCH_VIEWS, type SketchView } from "./model";
const xml = (text: string) => text.replace(/[<>&"']/g, (symbol) => ({
  "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
})[symbol]!);

export function modelSketchSvg(input: Geometry, title: string, view: SketchView, scale = 100, signal?: AbortSignal, expressive = view === "human-eye", compact = false) {
  const model = convertGeometry(input, "m");
  const drawing = buildVectorDrawingScene(model, undefined, compact ? 2 : 3);
  try {
    const projected: ReferenceView = view === "roof" || view === "plan" ? "top" : view;
    const floor = (model.levels ?? []).reduce((base, level) => Math.min(base, level.base), Infinity);
    const datum = Number.isFinite(floor) ? floor : 0;
    const span = drawing.bounds.max.y - drawing.bounds.min.y;
    const cut: SectionPlane | undefined = view === "section" ? { axis: "z", position: 50, flipped: false }
      : view === "plan" && span > 0 ? { axis: "y",
        position: Math.max(0, Math.min(100, (drawing.bounds.max.y - datum - 1.2) / span * 100)), flipped: false } : undefined;
    const scene = drawing.project(projected, cut, signal, expressive && !compact);
    if (!scene.edges.length) throw new Error("No visible linework was available for this sketch.");
    const edges = [...scene.edges, ...scene.cutEdges];
    const minX = edges.reduce((n, edge) => Math.min(n, edge[0][0], edge[1][0]), Infinity);
    const minY = edges.reduce((n, edge) => Math.min(n, edge[0][1], edge[1][1]), Infinity);
    const maxX = edges.reduce((n, edge) => Math.max(n, edge[0][0], edge[1][0]), -Infinity);
    const maxY = edges.reduce((n, edge) => Math.max(n, edge[0][1], edge[1][1]), -Infinity);
    const measured = view !== "human-eye" && view !== "isometric";
    const k = measured ? 1000 / scale : 240 / Math.max(maxX - minX, maxY - minY, 0.001);
    const w = Math.max(110, 30 + (maxX - minX) * k), h = Math.max(70, 48 + (maxY - minY) * k);
    const x0 = (w - (maxX - minX) * k) / 2, y0 = 30;
    const at = ([x, y]: readonly number[]) => `${(x0 + (x - minX) * k).toFixed(3)},${(y0 + (maxY - y) * k).toFixed(3)}`;
    const closed = (ring: readonly (readonly number[])[]) => `M${ring.map(at).join("L")}Z`;
    const segments = (lines: typeof edges) => lines.map(([a, b]) => `M${at(a)}L${at(b)}`).join("");
    const silhouettes = new Set(scene.silhouetteEdges);
    const interiorEdges = scene.edges.filter((edge) => !silhouettes.has(edge));
    const heading = xml(title.trim().slice(0, 160) || "Studio model");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(3)}mm" height="${h.toFixed(3)}mm" viewBox="0 0 ${w.toFixed(3)} ${h.toFixed(3)}">
<title>${heading} · ${SKETCH_VIEWS[view]}</title>
<desc>${measured ? `Print at actual size 1:${scale}` : "Illustrative projection"} from the canonical Studio model.</desc>
<g id="labels" fill="#343632" font-family="sans-serif">
<text x="15" y="13" font-size="4.8">${heading}</text>
<text x="15" y="20" font-size="3.1">${SKETCH_VIEWS[view]}${measured ? ` · 1:${scale}` : ""}</text></g>
${compact ? "" : `<g id="vector-tone" fill="#eeede8"><path d="${scene.tone.map(closed).join("")}"/></g>`}
${scene.hatchEdges.length ? `<g id="material-hatch" fill="none" stroke="#9b958b" stroke-width=".11"><path d="${segments(scene.hatchEdges)}"/></g>` : ""}
<g id="visible-edges" fill="none" stroke="#3b3e39" stroke-linecap="round" stroke-linejoin="round" stroke-width=".2"><path d="${segments(interiorEdges)}"/></g>
<g id="silhouette-edges" fill="none" stroke="#1d1f1c" stroke-linecap="round" stroke-linejoin="round" stroke-width=".44"><path d="${segments(scene.silhouetteEdges)}"/></g>
<g id="section-poche" fill="#dad8cf" fill-rule="evenodd" stroke="#1d1f1c" stroke-linejoin="round" stroke-width=".48">${scene.cutFill.map((p) => `<path d="${p.map(closed).join("")}"/>`).join("")}<path fill="none" d="${segments(scene.cutEdges)}"/></g>
</svg>`;
  } finally {
    drawing.dispose();
  }
}

/** Compare the baseline and chosen canonical design in two independently fitted vector panels. */
export function modelEvolutionSvg(before: Geometry, selected: Geometry, choice: string) {
  return modelEvolutionSeriesSvg([{ model: before, title: "Baseline construction plan" }, { model: selected, title: choice }]);
}

/** Draw recorded model states in order. Each panel fits its own bounds and is labelled with its source edit. */
export function modelEvolutionSeriesSvg(states: readonly { model: Geometry; title: string }[], compact = false) {
  if (states.length < 2 || states.length > 6) throw new Error("Compare between two and six recorded design states.");
  const columns = Math.min(3, states.length), width = 270 * columns, height = 16 + Math.ceil(states.length / columns) * 194;
  const panels = states.map(({ model, title }, index) => {
    const drawing = modelSketchSvg(model, title, "isometric", 100, undefined, false, compact);
    const start = drawing.indexOf(">");
    const bounds = /viewBox="([^"]+)"/.exec(drawing.slice(0, start))?.[1];
    if (!bounds) throw new Error("The model projection has no vector extent.");
    const layers = drawing.slice(start + 1, -6).replace(/\bid="/g, `id="panel-${index + 1}-`);
    return `<svg x="${5 + (index % columns) * 270}" y="${16 + Math.floor(index / columns) * 194}" width="260" height="182" viewBox="${bounds}">${layers}</svg>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">
<title>Recorded Studio concept evolution</title><desc>Recorded canonical designs in independently fitted isometric views.</desc>
<text x="10" y="12" font-size="7" font-family="sans-serif">Concept evolution</text>
${panels.join("")}</svg>`;
}
