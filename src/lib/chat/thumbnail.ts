import type { Geometry } from "@/lib/vision/schemas";

/**
 * Produces a lightweight, scaled axonometric SVG data-URL preview directly from
 * compiled Geometry (`floor`, `walls`, `forms`), so 3D artifact cards display real
 * architectural massing without mounting inline WebGL contexts in the chat stream.
 */
export function renderGeometryThumbnailSvg(geometry: Geometry, title = "3D Model"): string {
  const iso = (x: number, y: number, z: number): [number, number] => [
    (x - y) * 0.866,
    (x + y) * 0.45 - z * 0.9,
  ];

  const polys: { points: [number, number][]; fill: string; stroke: string; depth: number; opacity?: number }[] = [];

  if (geometry.floor.length >= 3) {
    polys.push({
      points: geometry.floor.map(([x, y]) => iso(x, y, 0)),
      fill: "#DCE6CE",
      stroke: "#4F5D43",
      depth: -20,
      opacity: 0.45,
    });
  }

  for (const wall of geometry.walls ?? []) {
    const base = wall.base ?? 0;
    const top = base + wall.height;
    const p0 = iso(wall.a[0], wall.a[1], base);
    const p1 = iso(wall.b[0], wall.b[1], base);
    const p2 = iso(wall.b[0], wall.b[1], top);
    const p3 = iso(wall.a[0], wall.a[1], top);
    const midDepth = (wall.a[0] + wall.b[0] + wall.a[1] + wall.b[1]) / 2;
    polys.push({
      points: [p0, p1, p2, p3],
      fill: wall.glazed ? "#DCE6F2" : "#EDE7DC",
      stroke: wall.glazed ? "#45566A" : "#35322E",
      depth: midDepth,
      opacity: wall.glazed ? 0.72 : 0.94,
    });
  }

  for (const form of geometry.forms ?? []) {
    const base = form.base ?? 0;
    if (form.kind === "extrude" && form.outline.length >= 3) {
      const top = base + form.height;
      const roofPts = form.outline.map(([x, y]) => iso(x, y, top));
      const cx = form.outline.reduce((s, p) => s + p[0], 0) / form.outline.length;
      const cy = form.outline.reduce((s, p) => s + p[1], 0) / form.outline.length;
      const isGlass = form.role === "atrium" || form.role === "canopy";
      const isWarm = form.role === "dome" || form.role === "plinth";
      polys.push({
        points: roofPts,
        fill: isGlass ? "#DCE6F2" : isWarm ? "#F1D4DC" : "#E6DEC9",
        stroke: "#35322E",
        depth: cx + cy + top * 0.35,
        opacity: isGlass ? 0.65 : 0.9,
      });
    } else if (form.kind === "sweep" && form.spine.points.length >= 2) {
      const pts = form.spine.points;
      const top = base + form.height;
      const p0 = iso(pts[0][0], pts[0][1], top);
      const p1 = iso(pts[pts.length - 1][0], pts[pts.length - 1][1], top);
      polys.push({
        points: [p0, p1],
        fill: "none",
        stroke: "#9A483A",
        depth: pts[0][0] + pts[0][1] + top * 0.35,
        opacity: 0.9,
      });
    } else if (form.kind === "component") {
      const [cx, cy] = form.center;
      const comp = form.component as { width?: number; radius?: number; height?: number; length?: number };
      const span = Math.max(1.0, (comp.width ?? comp.length ?? comp.radius ?? 2) * 0.45);
      const top = base + Math.max(0.8, comp.height ?? 2.4);
      const pts = [
        iso(cx - span, cy - span, top),
        iso(cx + span, cy - span, top),
        iso(cx + span, cy + span, top),
        iso(cx - span, cy + span, top),
      ];
      polys.push({
        points: pts,
        fill: "#F5E7BB",
        stroke: "#79736C",
        depth: cx + cy + top * 0.35,
        opacity: 0.85,
      });
    }
  }

  if (polys.length === 0) {
    const fallback = [iso(-4, -4, 0), iso(4, -4, 0), iso(4, 4, 0), iso(-4, 4, 0)];
    polys.push({ points: fallback, fill: "#EDE7DC", stroke: "#35322E", depth: 0, opacity: 0.85 });
  }

  const allPts = polys.flatMap((p) => p.points);
  let minX = Math.min(...allPts.map((p) => p[0]));
  let maxX = Math.max(...allPts.map((p) => p[0]));
  let minY = Math.min(...allPts.map((p) => p[1]));
  let maxY = Math.max(...allPts.map((p) => p[1]));
  const spanX = Math.max(4, maxX - minX);
  const spanY = Math.max(4, maxY - minY);
  const padX = spanX * 0.14;
  const padY = spanY * 0.16;
  minX -= padX;
  maxX += padX;
  minY -= padY;
  maxY += padY;
  const vbW = maxX - minX;
  const vbH = maxY - minY;

  polys.sort((a, b) => a.depth - b.depth);

  const elements = polys
    .map((poly) => {
      const ptsAttr = poly.points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");
      if (poly.points.length === 2) {
        const [[x1, y1], [x2, y2]] = poly.points;
        return `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${poly.stroke}" stroke-width="${(vbW * 0.008).toFixed(2)}" stroke-linecap="round"/>`;
      }
      return `<polygon points="${ptsAttr}" fill="${poly.fill}" fill-opacity="${poly.opacity ?? 0.9}" stroke="${poly.stroke}" stroke-width="${(vbW * 0.005).toFixed(2)}" stroke-linejoin="round"/>`;
    })
    .join("");

  const safeTitle = title.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(2)} ${minY.toFixed(2)} ${vbW.toFixed(2)} ${vbH.toFixed(2)}" width="480" height="280" role="img" aria-label="${safeTitle} preview"><rect x="${minX.toFixed(2)}" y="${minY.toFixed(2)}" width="${vbW.toFixed(2)}" height="${vbH.toFixed(2)}" fill="#F5EFE7"/>${elements}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
