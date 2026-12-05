import { arcPoints, type PlanLayout } from "./layout-schema";

// One drawing of a plan layout, used by the 2D review in the studio, by the model's inspection pass (drawn over
// the original reference) and by the evaluation. Pure: an SVG string in the reference image's pixel frame.

type P = [number, number];
const PASTEL = ["#f3d9b1", "#cfe3c8", "#c9dcef", "#ead1e6", "#f1e6a8", "#d6d0ee", "#c8e6e1", "#f2cfc4"];
const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Wall centre line as image-normalised points, with arcs sampled. */
export function wallLine(wall: PlanLayout["walls"][number], aspect: number, segments = 16): P[] {
  const toPlan = ([x, y]: P): P => [x * aspect, y];
  return arcPoints(toPlan(wall.a), toPlan(wall.b), wall.bulge, segments).map(([x, y]) => [x / aspect, y]);
}

export type LayoutSvgOptions = {
  width: number;
  height: number;
  /** "plan": a clean redraw on white. "overlay": walls in red with their numbers, for drawing over the reference. */
  mode: "plan" | "overlay";
  /** Highlighted room ids (the review's selection). */
  selected?: string[];
};

export function layoutSvg(layout: PlanLayout, { width, height, mode, selected = [] }: LayoutSvgOptions): string {
  const px = ([x, y]: P) => `${(x * width).toFixed(1)},${(y * height).toFixed(1)}`;
  const ring = (pts: P[]) => `M${pts.map(px).join("L")}Z`;
  const flagged = new Map(layout.issues.filter((i) => i.roomId).map((i) => [i.roomId!, i.kind]));
  const font = Math.round(Math.max(width, height) / 55);
  const parts: string[] = [];
  if (mode === "plan") {
    parts.push(`<defs><pattern id="hatch" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="16" height="16" fill="#fff"/><line x1="0" y1="0" x2="0" y2="16" stroke="#c2410c" stroke-width="4"/></pattern></defs><rect width="100%" height="100%" fill="#fff"/>`);
    layout.rooms.forEach((room, i) => {
      const issue = flagged.get(room.id);
      const fill = issue === "unnamed_room" ? "url(#hatch)" : issue === "several_names" ? "#f6b3a8" : PASTEL[i % PASTEL.length];
      const stroke = selected.includes(room.id) ? ` stroke="#1d4ed8" stroke-width="${font / 3}"` : "";
      parts.push(`<path data-room="${esc(room.id)}" d="${[ring(room.outline), ...room.holes.map(ring)].join(" ")}" fill="${fill}" fill-rule="evenodd"${stroke}/>`);
    });
  }
  for (const wall of layout.walls) {
    const line = wallLine(wall, layout.aspect);
    const colour = mode === "overlay" ? "#e11d48" : "#111";
    const w = mode === "overlay" ? font / 5 : wall.outer ? font / 2.6 : font / 3.6;
    parts.push(`<polyline data-wall="${esc(wall.id)}" points="${line.map(px).join(" ")}" fill="none" stroke="${colour}" stroke-width="${w.toFixed(1)}" stroke-linecap="square" stroke-linejoin="miter"/>`);
    if (mode === "overlay") {
      const mid = line[Math.floor(line.length / 2)] ?? wall.a;
      const at = line.length > 2 ? mid : ([(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2] as P);
      parts.push(`<text x="${(at[0] * width).toFixed(1)}" y="${(at[1] * height).toFixed(1)}" font-family="Arial" font-weight="bold" font-size="${font}" fill="#1d4ed8" stroke="#fff" stroke-width="${font / 6}" paint-order="stroke" text-anchor="middle" dominant-baseline="middle">${esc(wall.id.replace(/^lw/, ""))}</text>`);
    }
  }
  if (mode === "plan") {
    for (const room of layout.rooms) {
      const xs = room.outline.map((p) => p[0]), ys = room.outline.map((p) => p[1]);
      const cx = ((Math.min(...xs) + Math.max(...xs)) / 2) * width, cy = ((Math.min(...ys) + Math.max(...ys)) / 2) * height;
      parts.push(`<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" font-family="Arial" font-size="${font}" fill="#111" text-anchor="middle" dominant-baseline="middle">${esc(room.label ?? "?")}</text>`);
    }
    for (const stair of layout.stairs) parts.push(`<polyline points="${stair.points.map(px).join(" ")}" fill="none" stroke="#7c3aed" stroke-width="${font / 4}" stroke-dasharray="${font / 3} ${font / 3}"/>`);
    for (const opening of layout.openings) parts.push(`<circle cx="${(opening.at[0] * width).toFixed(1)}" cy="${(opening.at[1] * height).toFixed(1)}" r="${font / 3}" fill="${opening.wallId ? "#1d4ed8" : "#c2410c"}"/>`);
    for (const issue of layout.issues) if (issue.at && (issue.kind === "open_end" || issue.kind === "label_outside")) {
      parts.push(`<circle cx="${(issue.at[0] * width).toFixed(1)}" cy="${(issue.at[1] * height).toFixed(1)}" r="${font / 2}" fill="none" stroke="#c2410c" stroke-width="${font / 6}"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${parts.join("")}</svg>`;
}
