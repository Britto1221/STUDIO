import "server-only";
import sharp from "sharp";
import { z } from "zod";
import { LayoutReading, type PlanLayout } from "@/lib/vision/layout-schema";
import { layoutSvg, wallLine } from "@/lib/vision/layout-svg";
import type { ModelCall, PassCall, Source } from "./recognition";

// Gemini side of the layout-first reading: one call per plan reference asks for the drawing's walls, closed
// curved walls, labels with the point each one names, openings and stairs, on a 0 to 1000 grid. Rooms are not
// asked for: they are found between the walls deterministically (../vision/layout), so a room drawn without a
// label, or three rooms named by one label, are still three rooms.

const GRID = 1000;
const Pt = z.object({ x: z.number(), y: z.number() });
const WireLayout = z.object({
  walls: z.array(z.object({
    from: Pt, to: Pt,
    curved: z.boolean(),
    /** A point on the curve about halfway between the ends, only for a curved wall. */
    via: Pt.nullable(),
    outer: z.boolean(),
  })).max(300),
  ovals: z.array(z.object({ center: Pt, halfWidth: z.number(), halfHeight: z.number() })).max(20),
  labels: z.array(z.object({
    text: z.string().max(120),
    written: Pt,
    arrow: z.boolean(),
    /** Where the label points: the arrow's tip, or for text written inside a space, a point in that space. */
    names: Pt,
  })).max(80),
  openings: z.array(z.object({ kind: z.enum(["door", "window", "opening"]), at: Pt, from: Pt.nullable().optional(), to: Pt.nullable().optional() })).max(120),
  stairs: z.array(z.object({ curved: z.boolean(), path: z.array(Pt).min(2).max(30), entranceSteps: z.boolean().optional() })).max(30),
});

const SYSTEM = "You read architectural floor plans and notebook sketches of plans for an architecture student. You report the drawn lines precisely, never invent anything that is not drawn, and output JSON only.";

const PROMPT = `Read this floor plan as an architect would before modelling it. All points are x (to the right) and y (down) on a 0 to 1000 grid of the full image.

If the sheet contains multiple views, trace only the primary floor plan. Exclude insets such as perspective views, massing diagrams, outline diagrams, the scale bar, and the north arrow.

walls: every wall line of the building, as straight segments from one corner or junction to the next. Split a wall where another wall meets it. Include the outer walls and every internal partition, including short ones between neighbouring rooms. A wall that is drawn as a curve is one item with curved true and via = a point on the curve about halfway along it. Set outer true for walls on the outside edge of the building. Do not report furniture (desks, tables, beds, fixtures), notebook ruling, arrows, leader lines, dimension lines, hatching or the outline of written text.
ovals: walls drawn as a closed circle or ellipse (for example a round room), with their centre and half width and half height. Do not also report them in walls.
labels: every handwritten or printed name of a space (room, block, corridor, stairs). written: where the text is. arrow: true when an arrow or leader line leads from the text to a space. names: the point the label refers to: the arrow's tip, or, for text written inside a space, a point inside that space. Text outside the building with an arrow names the space the arrow points into, not the place where the text is written.
openings: each door (often drawn as a swing arc or a gap in a wall), window or open gap, at its centre on the wall. Give from and to as the two jamb positions along the host wall, or null for both when the extent is unclear. Continue the wall centre line through doors and windows so they can be cut out of the wall.
stairs: one walking line per whole flight, running from bottom to top and across the treads. Each tread is part of the same flight. Desks, rows of seats and repeated hatch lines are not stairs. Curved true for a curved stair. Use entranceSteps true only for a short entry or site flight that does not connect storeys.
Report only what is drawn. If no walls are drawn, return empty lists.`;

export function layoutCall(source: Source): PassCall {
  return { system: SYSTEM, prompt: PROMPT, schema: WireLayout, images: [{ label: "Plan", bytes: source.bytes }] };
}

/** Model answer → the normalised reading ../vision/layout validates. Out-of-grid points are clamped to the image. */
export function toLayoutReading(raw: unknown): LayoutReading {
  const wire = WireLayout.parse(raw);
  const p = (q: { x: number; y: number }): [number, number] => [Math.min(1, Math.max(0, q.x / GRID)), Math.min(1, Math.max(0, q.y / GRID))];
  return LayoutReading.parse({
    walls: wire.walls.map((w) => ({ a: p(w.from), b: p(w.to), through: w.curved && w.via ? p(w.via) : null, outer: w.outer })),
    ovals: wire.ovals.filter((o) => o.halfWidth > 0 && o.halfHeight > 0).map((o) => ({ center: p(o.center), rx: o.halfWidth / GRID, ry: o.halfHeight / GRID })),
    labels: wire.labels.map((l) => ({ text: l.text, at: p(l.written), target: p(l.names), arrow: l.arrow })),
    openings: wire.openings.map((o) => ({ kind: o.kind, at: p(o.at), ...(o.from && o.to ? { ends: [p(o.from), p(o.to)] } : {}) })),
    stairs: wire.stairs.map((s) => ({ curved: s.curved, points: s.path.map(p), entranceSteps: s.entranceSteps })),
  });
}

export async function readLayout(source: Source, call: ModelCall): Promise<LayoutReading> {
  return toLayoutReading(await call(layoutCall(source)));
}

// ---- Inspection and correction --------------------------------------------------------------------
// One bounded look at the result: the model sees the drawing and the reconstructed walls drawn over it in red with
// their numbers, and lists what is missing or extra. The corrections are applied to the walls and the rooms are
// found again deterministically. One round per plan reference, so it costs one call.

const WireReview = z.object({
  missingWalls: z.array(z.object({ from: Pt, to: Pt, curved: z.boolean(), via: Pt.nullable() })).max(80),
  missingOvals: z.array(z.object({ center: Pt, halfWidth: z.number(), halfHeight: z.number() })).max(10),
  extraWalls: z.array(z.number().int()).max(120),
});

const REVIEW_PROMPT = `The first image is a floor plan. The second image is the same plan with the walls read from it drawn over it as red lines, each with its blue number. Compare them carefully, region by region.
missingWalls: wall lines that are drawn in the plan but have no red line over them, including outer walls, partitions between neighbouring rooms and short walls that close a room. Give each as a straight segment from end to end (split at junctions); a curved wall has curved true and via = a point on the curve halfway along.
missingOvals: closed circular or elliptical walls with no red line over them (for example a round room inside a larger curved space).
extraWalls: the numbers of red lines that are not walls in the plan (furniture, writing, arrows, notebook lines, or a line drawn twice).
Points are x (to the right) and y (down) on a 0 to 1000 grid. Report only what you can see. If everything matches, return empty lists.`;

export async function reviewCall(source: Source, layout: PlanLayout): Promise<PassCall> {
  const { width, height } = source.size;
  const overlay = await sharp(source.bytes)
    .composite([{ input: Buffer.from(layoutSvg(layout, { width, height, mode: "overlay" })) }])
    .jpeg({ quality: 88 }).toBuffer();
  return {
    system: SYSTEM, prompt: REVIEW_PROMPT, schema: WireReview,
    images: [{ label: "Plan", bytes: source.bytes }, { label: "Walls read so far (red, numbered)", bytes: overlay }],
  };
}

/** The reading the layout was made from, corrected: extra walls removed, missing walls and ovals added. */
export function applyReview(layout: PlanLayout, raw: unknown): { reading: LayoutReading; added: number; removed: number } {
  const review = WireReview.parse(raw);
  const p = (q: { x: number; y: number }): [number, number] => [Math.min(1, Math.max(0, q.x / GRID)), Math.min(1, Math.max(0, q.y / GRID))];
  const extra = new Set(review.extraWalls.map((n) => `lw${n}`));
  const kept = layout.walls.filter((w) => !extra.has(w.id));
  const walls = kept.map((w) => {
    // A curved wall goes back in through its own midpoint.
    const line = wallLine(w, layout.aspect, 2);
    return { a: w.a, b: w.b, through: w.bulge ? line[1] : null, outer: w.outer };
  });
  return {
    reading: LayoutReading.parse({
      walls: [...walls, ...review.missingWalls.map((m) => ({ a: p(m.from), b: p(m.to), through: m.curved && m.via ? p(m.via) : null, outer: false }))],
      ovals: review.missingOvals.filter((o) => o.halfWidth > 0 && o.halfHeight > 0).map((o) => ({ center: p(o.center), rx: o.halfWidth / GRID, ry: o.halfHeight / GRID })),
      labels: layout.labels,
      openings: layout.openings.map(({ kind, at, ends }) => ({ kind, at, ends })),
      stairs: layout.stairs.map(({ curved, points, entranceSteps }) => ({ curved, points, entranceSteps })),
    }),
    added: review.missingWalls.length + review.missingOvals.length,
    removed: layout.walls.length - kept.length,
  };
}
