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
const Pt = z.object({ x: z.number().finite(), y: z.number().finite() });
const WireBox = z.object({ x: z.number().finite(), y: z.number().finite(), w: z.number().finite(), h: z.number().finite() });
const WireConfidence = z.enum(["high", "medium", "low"]);
const WireProvenance = z.enum(["observed", "inferred"]);

const WireLayout = z.object({
  walls: z.array(z.object({
    from: Pt, to: Pt,
    curved: z.boolean(),
    /** A point on the curve about halfway between the ends, only for a curved wall. */
    via: Pt.nullable(),
    outer: z.boolean(),
    role: z.enum(["exterior", "interior", "structural", "partition"]).optional(),
    thicknessPx: z.number().positive().finite().nullable().optional(),
    confidence: WireConfidence.optional(),
    provenance: WireProvenance.optional(),
  })).max(300),
  ovals: z.array(z.object({ center: Pt, halfWidth: z.number().finite(), halfHeight: z.number().finite() })).max(20),
  labels: z.array(z.object({
    text: z.string().max(120),
    written: Pt,
    arrow: z.boolean(),
    /** Where the label points: the arrow's tip, or for text written inside a space, a point in that space. */
    names: Pt,
  })).max(80),
  openings: z.array(z.object({
    kind: z.enum(["door", "window", "opening"]),
    at: Pt,
    from: Pt.nullable().optional(),
    to: Pt.nullable().optional(),
    swing: z.enum(["in", "out", "double", "sliding", "unknown"]).optional(),
    tag: z.string().max(40).optional(),
    confidence: WireConfidence.optional(),
    provenance: WireProvenance.optional(),
  })).max(120),
  stairs: z.array(z.object({
    curved: z.boolean(),
    path: z.array(Pt).min(2).max(30),
    entranceSteps: z.boolean().optional(),
    direction: z.enum(["up", "down", "unknown"]).optional(),
    treadCount: z.number().int().positive().max(200).nullable().optional(),
    landings: z.array(z.array(Pt).min(3).max(24)).max(8).optional(),
    fromLevel: z.string().max(60).optional(),
    toLevel: z.string().max(60).optional(),
    confidence: WireConfidence.optional(),
    provenance: WireProvenance.optional(),
  })).max(30),
  columns: z.array(z.object({
    at: Pt,
    shape: z.enum(["circle", "rect", "unknown"]),
    radiusGrid: z.number().positive().finite().optional(),
    widthGrid: z.number().positive().finite().optional(),
    heightGrid: z.number().positive().finite().optional(),
    confidence: WireConfidence,
    provenance: WireProvenance,
    evidence: z.string().max(200).optional(),
  })).max(120).optional(),
  excludedZones: z.array(z.object({
    kind: z.enum(["furniture", "kitchen_counter", "ceiling_coffer", "sheet_border", "dimension_chain", "text_symbol", "schedule", "other"]),
    region: WireBox,
    confidence: WireConfidence,
    provenance: WireProvenance,
    note: z.string().max(160).optional(),
  })).max(120).optional(),
  subPlans: z.array(z.object({
    id: z.string().trim().min(1).max(40),
    drawingKind: z.enum(["floor_plan", "elevation", "section", "schedule", "detail", "legend", "other"]).optional(),
    level: z.string().max(60),
    floorRank: z.number().int().min(-5).max(30).nullable().optional(),
    buildingId: z.string().trim().min(1).max(40).optional(),
    region: WireBox,
    confidence: WireConfidence.optional(),
    provenance: WireProvenance.optional(),
    missingInformation: z.array(z.string().max(160)).max(8).optional(),
  })).max(16).optional(),
});

const SYSTEM = "You read architectural floor plans and notebook sketches of plans for an architecture student. You report the drawn lines precisely, distinguish directly observed evidence from inference, never invent dimensions or unseen geometry, and output JSON only.";

const PROMPT = `Read this floor plan as an architect would before modelling it. All points are x (to the right) and y (down) on a 0 to 1000 grid of the full image.

Inspect the entire sheet before identifying drawing regions. If the sheet contains multiple drawings, views, or storeys, list every distinct drawing region in subPlans (with id, drawingKind: floor_plan | elevation | section | schedule | detail | legend | other, readable level label or "" when missing, floorRank integer only when explicitly supported by evidence else null, optional buildingId when separate buildings/wings/units are shown, region {x, y, w, h}, confidence, provenance, and missingInformation). Never infer floor ordering from sheet position alone, never invent unreadable labels, never merge separate overlapping drawings, and never classify schedules, elevations, sections, or uncertain ambiguous drawings as floor_plan. Trace the primary floor plan in walls/openings/stairs/labels without fabricating walls or rooms for non-plan regions. Exclude non-plan insets, perspective views, massing diagrams, scale bars, and north arrows from walls.

walls: every wall line of the building, as straight segments from one corner or junction to the next. Split a wall where another wall meets it. Include the outer walls and every internal partition, including short ones between neighbouring rooms. A wall that is drawn as a curve is one item with curved true and via = a point on the curve about halfway along it. Set outer true for walls on the outside edge of the building. When supported by the drawing, set role (exterior, interior, structural, or partition), confidence (high, medium, low), provenance (observed when clearly drawn, inferred when interrupted or uncertain), and thicknessPx only when wall faces are visibly measurable in image pixels (otherwise null). Never invent wall thickness or missing walls. Do not report furniture, kitchen counters/cabinetry, ceiling coffer beams, drawing borders, dimension lines, hatching, or written text as walls.
ovals: walls drawn as a closed circle or ellipse (for example a round room), with their centre and half width and half height. Do not also report them in walls.
labels: every handwritten or printed name of a space (room, block, corridor, stairs). written: where the text is. arrow: true when an arrow or leader line leads from the text to a space. names: the point the label refers to: the arrow's tip, or, for text written inside a space, a point inside that space.
openings: each door (often drawn as a swing arc or a gap in a wall), window or open gap, at its centre on the wall. Give from and to as the two jamb positions along the host wall, or null for both when the extent is unclear. Include swing (in, out, double, sliding, unknown) and printed tag when legible. Continue the wall centre line through doors and windows so they can be cut out of the wall. Never invent unseen doors or windows.
stairs: one walking line per whole flight, running from bottom to top across treads, with optional direction (up, down, unknown), treadCount when countable (otherwise null), landings polygons when visible, and fromLevel/toLevel when annotated. Desks, rows of seats and repeated hatch lines are not stairs. Curved true for a curved stair. Use entranceSteps true only for a short entry or site flight that does not connect storeys.
columns: identifiable structural columns or pillars with at, shape (circle, rect, unknown), optional radiusGrid/widthGrid/heightGrid, confidence, provenance, and brief evidence.
excludedZones: regions of non-wall marks that must not be treated as walls (kind: furniture, kitchen_counter, ceiling_coffer, sheet_border, dimension_chain, text_symbol, schedule, or other), with bounding region {x, y, w, h}, confidence, and provenance.
Report only what is drawn. Mark uncertain items with low confidence and inferred provenance. If no walls are drawn, return empty lists.`;

export function layoutCall(source: Source): PassCall {
  return { system: SYSTEM, prompt: PROMPT, schema: WireLayout, images: [{ label: "Plan", bytes: source.bytes }] };
}

function normalizeProvenance(provenance: "observed" | "inferred" | undefined, confidence: "high" | "medium" | "low" | undefined) {
  if (!provenance) return undefined;
  // Low-confidence interpretations must never be marked as verified/observed evidence.
  return confidence === "low" && provenance === "observed" ? "inferred" : provenance;
}

function normalizeBox(box: { x: number; y: number; w: number; h: number }) {
  const x = Math.min(1, Math.max(0, box.x / GRID));
  const y = Math.min(1, Math.max(0, box.y / GRID));
  const w = Math.min(1 - x, Math.max(0, box.w / GRID));
  const h = Math.min(1 - y, Math.max(0, box.h / GRID));
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** Model answer → the normalised reading ../vision/layout validates. Out-of-grid points are clamped to the image. */
export function toLayoutReading(raw: unknown): LayoutReading {
  const wire = WireLayout.parse(raw);
  const p = (q: { x: number; y: number }): [number, number] => [Math.min(1, Math.max(0, q.x / GRID)), Math.min(1, Math.max(0, q.y / GRID))];
  const columns = wire.columns?.map((col) => {
    const provenance = normalizeProvenance(col.provenance, col.confidence) ?? "inferred";
    const radiusNorm = col.radiusGrid !== undefined ? Math.min(0.25, col.radiusGrid / GRID) : undefined;
    const widthNorm = col.widthGrid !== undefined ? Math.min(0.25, col.widthGrid / GRID) : undefined;
    const heightNorm = col.heightGrid !== undefined ? Math.min(0.25, col.heightGrid / GRID) : undefined;
    return {
      at: p(col.at),
      shape: col.shape,
      ...(radiusNorm && radiusNorm > 0 ? { radiusNorm } : {}),
      ...(widthNorm && widthNorm > 0 ? { widthNorm } : {}),
      ...(heightNorm && heightNorm > 0 ? { heightNorm } : {}),
      confidence: col.confidence,
      provenance,
      ...(col.evidence ? { evidence: col.evidence } : {}),
    };
  });
  const excludedZones = wire.excludedZones?.flatMap((zone) => {
    const region = normalizeBox(zone.region);
    if (!region) return [];
    const provenance = normalizeProvenance(zone.provenance, zone.confidence) ?? "inferred";
    return [{
      kind: zone.kind,
      region,
      confidence: zone.confidence,
      provenance,
      ...(zone.note ? { note: zone.note } : {}),
    }];
  });
  const seenSubPlanIds = new Set<string>();
  const subPlans = wire.subPlans?.flatMap((sp) => {
    const region = normalizeBox(sp.region);
    if (!region) return [];
    let id = sp.id;
    const extraMissing: string[] = [];
    if (seenSubPlanIds.has(id)) {
      let suffix = 2;
      while (seenSubPlanIds.has(`${sp.id}-${suffix}`)) suffix++;
      id = `${sp.id}-${suffix}`.slice(0, 40);
      extraMissing.push(`Duplicate sub-plan id "${sp.id}" disambiguated to "${id}".`);
    }
    seenSubPlanIds.add(id);
    const provenance = normalizeProvenance(sp.provenance, sp.confidence);
    const missingInformation = [...(sp.missingInformation ?? []), ...extraMissing].slice(0, 8);
    return [{
      id,
      ...(sp.drawingKind ? { drawingKind: sp.drawingKind } : {}),
      level: sp.level,
      ...(sp.floorRank !== undefined ? { floorRank: sp.floorRank } : {}),
      ...(sp.buildingId ? { buildingId: sp.buildingId } : {}),
      region,
      ...(sp.confidence ? { confidence: sp.confidence } : {}),
      ...(provenance ? { provenance } : {}),
      ...(missingInformation.length ? { missingInformation } : {}),
    }];
  });
  return LayoutReading.parse({
    walls: wire.walls.map((w) => {
      const provenance = normalizeProvenance(w.provenance, w.confidence);
      return {
        a: p(w.from),
        b: p(w.to),
        through: w.curved && w.via ? p(w.via) : null,
        outer: w.outer,
        ...(w.role ? { role: w.role } : {}),
        ...(w.thicknessPx !== undefined ? { thicknessPx: w.thicknessPx } : {}),
        ...(w.confidence ? { confidence: w.confidence } : {}),
        ...(provenance ? { provenance } : {}),
      };
    }),
    ovals: wire.ovals.filter((o) => o.halfWidth > 0 && o.halfHeight > 0).map((o) => ({ center: p(o.center), rx: o.halfWidth / GRID, ry: o.halfHeight / GRID })),
    labels: wire.labels.map((l) => ({ text: l.text, at: p(l.written), target: p(l.names), arrow: l.arrow })),
    openings: wire.openings.map((o) => {
      const provenance = normalizeProvenance(o.provenance, o.confidence);
      return {
        kind: o.kind,
        at: p(o.at),
        ...(o.from && o.to ? { ends: [p(o.from), p(o.to)] } : {}),
        ...(o.swing ? { swing: o.swing } : {}),
        ...(o.tag ? { tag: o.tag } : {}),
        ...(o.confidence ? { confidence: o.confidence } : {}),
        ...(provenance ? { provenance } : {}),
      };
    }),
    stairs: wire.stairs.map((s) => {
      const provenance = normalizeProvenance(s.provenance, s.confidence);
      return {
        curved: s.curved,
        points: s.path.map(p),
        entranceSteps: s.entranceSteps,
        ...(s.direction ? { direction: s.direction } : {}),
        ...(s.treadCount !== undefined ? { treadCount: s.treadCount } : {}),
        ...(s.landings?.length ? { landings: s.landings.map((ring) => ring.map(p)) } : {}),
        ...(s.fromLevel ? { fromLevel: s.fromLevel } : {}),
        ...(s.toLevel ? { toLevel: s.toLevel } : {}),
        ...(s.confidence ? { confidence: s.confidence } : {}),
        ...(provenance ? { provenance } : {}),
      };
    }),
    ...(columns?.length ? { columns } : {}),
    ...(excludedZones?.length ? { excludedZones } : {}),
    ...(subPlans?.length ? { subPlans } : {}),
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
  missingWalls: z.array(z.object({
    from: Pt,
    to: Pt,
    curved: z.boolean(),
    via: Pt.nullable(),
    confidence: WireConfidence.optional(),
    provenance: WireProvenance.optional(),
  })).max(80),
  missingOvals: z.array(z.object({ center: Pt, halfWidth: z.number().finite(), halfHeight: z.number().finite() })).max(10),
  extraWalls: z.array(z.number().int()).max(120),
});

const REVIEW_PROMPT = `The first image is a floor plan. The second image is the same plan with the walls read from it drawn over it as red lines, each with its blue number. Compare them carefully, region by region.
missingWalls: wall lines that are drawn in the plan but have no red line over them, including outer walls, partitions between neighbouring rooms and short walls that close a room. Give each as a straight segment from end to end (split at junctions); a curved wall has curved true and via = a point on the curve halfway along. Never invent walls inside excluded furniture, cabinetry, ceiling coffer, border, or dimension regions.
missingOvals: closed circular or elliptical walls with no red line over them (for example a round room inside a larger curved space).
extraWalls: the numbers of red lines that are not walls in the plan (furniture, writing, arrows, notebook lines, or a line drawn twice).
Points are x (to the right) and y (down) on a 0 to 1000 grid. Report only what you can see. If everything matches, return empty lists.`;

export type ReviewContext = {
  issues?: string[];
  excludedZoneCount?: number;
  confirmedLabels?: string[];
};

export async function reviewCall(source: Source, layout: PlanLayout, context?: ReviewContext): Promise<PassCall> {
  const { width, height } = source.size;
  const overlay = await sharp(source.bytes)
    .composite([{ input: Buffer.from(layoutSvg(layout, { width, height, mode: "overlay" })) }])
    .jpeg({ quality: 88 }).toBuffer();
  const contextLines = [
    layout.labels.length ? `Existing room labels: ${layout.labels.map((l) => l.text).slice(0, 20).join(", ")}.` : "",
    context?.issues?.length ? `Detected layout issues: ${context.issues.slice(0, 8).join(" | ")}.` : "",
    context?.excludedZoneCount ? `Excluded non-wall zones count: ${context.excludedZoneCount}.` : "",
    context?.confirmedLabels?.length ? `Confirmed protected elements (do not remove): ${context.confirmedLabels.slice(0, 12).join(", ")}.` : "",
  ].filter(Boolean).join("\n");
  return {
    system: SYSTEM,
    prompt: contextLines ? `${REVIEW_PROMPT}\n\nContext:\n${contextLines}` : REVIEW_PROMPT,
    schema: WireReview,
    images: [{ label: "Plan", bytes: source.bytes }, { label: "Walls read so far (red, numbered)", bytes: overlay }],
  };
}

function insideAnyExcludedZone(pt: [number, number], zones: PlanLayout["excludedZones"]): boolean {
  if (!zones?.length) return false;
  return zones.some((z) =>
    z.confidence === "high"
    && pt[0] >= z.region.x && pt[0] <= z.region.x + z.region.w
    && pt[1] >= z.region.y && pt[1] <= z.region.y + z.region.h);
}

/** The reading the layout was made from, corrected: extra walls removed, missing walls and ovals added safely. */
export function applyReview(layout: PlanLayout, raw: unknown): { reading: LayoutReading; added: number; removed: number } {
  const review = WireReview.parse(raw);
  const p = (q: { x: number; y: number }): [number, number] => [Math.min(1, Math.max(0, q.x / GRID)), Math.min(1, Math.max(0, q.y / GRID))];
  const extra = new Set(review.extraWalls.map((n) => `lw${n}`));
  const kept = layout.walls.filter((w) => !extra.has(w.id));
  const walls = kept.map((w) => {
    // A curved wall goes back in through its own midpoint, preserving Phase 1 metadata.
    const line = wallLine(w, layout.aspect, 2);
    return {
      a: w.a,
      b: w.b,
      through: w.bulge ? line[1] : null,
      outer: w.outer,
      ...(w.role ? { role: w.role } : {}),
      ...(w.thicknessPx !== undefined ? { thicknessPx: w.thicknessPx } : {}),
      ...(w.confidence ? { confidence: w.confidence } : {}),
      ...(w.provenance ? { provenance: w.provenance } : {}),
    };
  });
  const addedWalls = review.missingWalls.flatMap((m) => {
    const a = p(m.from);
    const b = p(m.to);
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-4) return [];
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (insideAnyExcludedZone(mid, layout.excludedZones)) return [];
    const provenance = normalizeProvenance(m.provenance ?? "inferred", m.confidence) ?? "inferred";
    return [{
      a,
      b,
      through: m.curved && m.via ? p(m.via) : null,
      outer: false,
      ...(m.confidence ? { confidence: m.confidence } : {}),
      provenance,
    }];
  });
  const addedOvals = review.missingOvals
    .filter((o) => o.halfWidth > 0 && o.halfHeight > 0)
    .map((o) => ({ center: p(o.center), rx: o.halfWidth / GRID, ry: o.halfHeight / GRID }));
  return {
    reading: LayoutReading.parse({
      walls: [...walls, ...addedWalls],
      ovals: addedOvals,
      labels: layout.labels,
      openings: layout.openings.map((o) => ({
        kind: o.kind,
        at: o.at,
        ...(o.ends ? { ends: o.ends } : {}),
        ...(o.swing ? { swing: o.swing } : {}),
        ...(o.tag ? { tag: o.tag } : {}),
        ...(o.confidence ? { confidence: o.confidence } : {}),
        ...(o.provenance ? { provenance: o.provenance } : {}),
      })),
      stairs: layout.stairs.map((s) => ({
        curved: s.curved,
        points: s.points,
        ...(s.entranceSteps !== undefined ? { entranceSteps: s.entranceSteps } : {}),
        ...(s.direction ? { direction: s.direction } : {}),
        ...(s.treadCount !== undefined ? { treadCount: s.treadCount } : {}),
        ...(s.landings ? { landings: s.landings } : {}),
        ...(s.fromLevel ? { fromLevel: s.fromLevel } : {}),
        ...(s.toLevel ? { toLevel: s.toLevel } : {}),
        ...(s.confidence ? { confidence: s.confidence } : {}),
        ...(s.provenance ? { provenance: s.provenance } : {}),
      })),
      ...(layout.columns?.length ? { columns: layout.columns } : {}),
      ...(layout.excludedZones?.length ? { excludedZones: layout.excludedZones } : {}),
      ...(layout.subPlans?.length ? { subPlans: layout.subPlans } : {}),
    }),
    added: addedWalls.length + addedOvals.length,
    removed: layout.walls.length - kept.length,
  };
}
