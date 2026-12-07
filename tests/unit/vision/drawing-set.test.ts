import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import polygon from "polygon-clipping";
import { describe, expect, it } from "vitest";
import { drawingSetPdf, furnishedPlanFormIds } from "@/features/vision/sheets/drawing-set";
import { clearRoom, clearSpans, planArea, wallPlan } from "@/features/vision/sheets/plan-geometry";
import { buildVectorDrawingScene } from "@/features/vision/sheets/vector-projection";
import { modelSketchSvg } from "@/features/vision/sheets/vector-sketch";
import { roomFromDimensions } from "@/lib/geometry/room";
import { roomBoundary } from "@/lib/geometry/room-boundary";
import { convertGeometry } from "@/lib/geometry/units";
import { wallPath } from "@/lib/geometry/wall-path";
import { Geometry } from "@/lib/vision/schemas";
import { compileConstruction } from "@/lib/vision/construction";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

describe("technical drawing geometry", () => {
  it("keeps the main roof when flashing is added to an adjoining roof", () => {
    const room = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const model = Geometry.parse({ ...room, roof: { kind: "flat", pitchDeg: 0 }, forms: [{
      id: "flashing", label: "Roof junction flashing", kind: "extrude", role: "roof", provenance: "proposed", base: 2.3, height: 0.18,
      outline: [[0, 0], [2, 0], [2, 0.15], [0, 0.15]], roofJunction: { roofId: "cover", adjoiningId: "wall" },
    }] });
    const scene = buildVectorDrawingScene(model);
    try {
      expect(scene.roofHeight).toBeCloseTo(3.12);
    } finally {
      scene.dispose();
    }
  });

  it("projects a planting row as two bounded crowns and trunks without mesh edges", () => {
    const room = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const model = Geometry.parse({ ...room, forms: [{ id: "trees", label: "Tree row", kind: "component", role: "landscape",
      provenance: "proposed", base: 0, center: [0, 0], rotation: 24,
      component: { type: "landscape", shape: "tree", radius: 1, height: 4, count: 2 } }] });
    const scene = buildVectorDrawingScene(model, new Set(["trees"]));
    try {
      const projected = scene.project("human-eye");
      expect(projected.edges.length).toBeGreaterThanOrEqual(96);
      expect(projected.edges.length).toBeLessThanOrEqual(104);
      expect(projected.silhouetteEdges).toHaveLength(0);
      expect(projected.tone).toHaveLength(96);
    } finally {
      scene.dispose();
    }
  });

  it("draws material hatch as vector strokes in an expressive perspective", () => {
    const room = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const model = Geometry.parse({ ...room, elementMaterials: room.walls.map(({ id }) => ({ elementId: id, material: "brick", color: "#9f624c" })) });
    const expressive = modelSketchSvg(model, "Brick room", "human-eye");
    const technical = modelSketchSvg(model, "Brick room", "human-eye", 100, undefined, false);
    expect(expressive).toMatch(/id="material-hatch"[^>]+><path d="M/);
    expect(technical).not.toContain('id="material-hatch"');
    expect(expressive).not.toContain("<image");
  });
  it("exports editable SVG paths at the requested physical scale", () => {
    const model = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const oneTo100 = modelSketchSvg(model, "Room <study>", "front", 100);
    const oneTo50 = modelSketchSvg(model, "Room", "front", 50);
    const width = (svg: string) => Number(svg.match(/width="([\d.]+)mm"/)?.[1]);
    expect(width(oneTo50) - 30).toBeCloseTo(2 * (width(oneTo100) - 30), 2);
    expect(oneTo100).toContain("Room &lt;study&gt;");
    expect(oneTo100).toContain('id="visible-edges"');
    expect(oneTo100).not.toMatch(/<image|data:image/);
    expect(modelSketchSvg(model, "Room", "isometric")).toMatch(/id="silhouette-edges"[^>]*><path d="M/);
  });

  it("includes floor-level fixture extrusions in the matching furnished plan", () => {
    const base = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const model = Geometry.parse({ ...base, forms: [
      { id: "prayer-row", label: "Prayer carpet row", kind: "extrude", role: "fixture", base: 0.015,
        provenance: "proposed", outline: [[1, 1], [7, 1], [7, 1.6], [1, 1.6]], height: 0.02 },
      { id: "pitch-surface", label: "Playing pitch", kind: "extrude", role: "landscape", base: 0.02,
        provenance: "proposed", outline: [[1, 2], [7, 2], [7, 5], [1, 5]], height: 0.2 },
      { id: "pitch-marking", label: "Pitch line frame", kind: "extrude", role: "fixture", base: 0.22,
        provenance: "proposed", outline: [[1.2, 2.2], [6.8, 2.2], [6.8, 4.8], [1.2, 4.8]], height: 0.04 },
      { id: "gate-seating", label: "Gate lounge seating", kind: "component", role: "seating", base: 0.4, levelId: "ground",
        provenance: "proposed", center: [3, 3], rotation: 0, component: { type: "seating", width: 3, rows: 2,
          rowSpacing: 1, stepHeight: 0.08, seatSpacing: 0.6, seatWidth: 0.5, seatDepth: 0.5, seatHeight: 0.45, thickness: 0.1, aisleWidth: 0.8 } },
      { id: "roof-ornament", label: "Roof ornament", kind: "extrude", role: "ornament", base: 3,
        provenance: "proposed", outline: [[1, 1], [2, 1], [2, 2], [1, 2]], height: 0.3 },
    ] });
    expect(furnishedPlanFormIds(model, { id: "ground", name: "Ground", base: 0 }))
      .toEqual(["prayer-row", "pitch-marking", "gate-seating"]);
  });

  it("uses model thickness and joints, cuts door openings and deducts walls and voids from room area", () => {
    const outline: [number, number][] = [[0, 0], [10, 0], [10, 8], [0, 8]];
    const walls = outline.map((a, i) => ({ id: `w${i}`, a, b: outline[(i + 1) % outline.length], thickness: 0.4, height: 3 }));
    const bands = wallPlan(walls, [{ id: "door", kind: "door", wallId: "w0", offset: 4, width: 2, height: 2.1, sill: 0 }]);
    expect(planArea(bands.envelope)).toBeCloseTo(10.4 * 8.4 - 9.6 * 7.6);
    expect(planArea(bands.solid)).toBeCloseTo(planArea(bands.envelope) - 0.8);
    expect(planArea(polygon.intersection(bands.solid, [[[4.1, -0.19], [5.9, -0.19], [5.9, 0.19], [4.1, 0.19]]]))).toBe(0);
    expect(planArea(clearRoom(outline, [[outline, [[3, 2], [4, 2], [4, 3], [3, 3]]]], bands.envelope))).toBeCloseTo(9.6 * 7.6 - 1);
    expect(clearSpans([[[[0, 0], [6, 0], [6, 2], [2, 2], [2, 7], [0, 7]]]], [3, 1])).toEqual([6, 2]);
  });

  it("validates enclosed rooms drawn along a canonical curved wall", () => {
    const model = roomFromDimensions({ length: 6, width: 4, height: 3, units: "m" });
    const walls = model.walls.map((wall, index) => ({ ...wall, levelId: "ground", ...(index === 0 ? { curveOffset: 0.45 } : {}) }));
    const curve = walls[0];
    const outline = [...wallPath(curve).points(), ...model.floor.slice(2)];
    const room = roomBoundary({ units: "m", walls, slabs: [{
      id: "ground-slab", spaceId: "ground", label: "Ground", outline, levelId: "ground", base: 0, thickness: 0.2, provenance: "confirmed",
    }] }, "ground", outline);
    expect(room?.wallIds).toContain(curve.id);
    expect(room?.area).not.toBe(6 * 4);
  });

  it("hides features behind the front wall and produces cut faces when the wall is clipped away", () => {
    const model = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const bare = buildVectorDrawingScene(model);
    const withColumn = buildVectorDrawingScene({ ...model, columns: [{ id: "hidden-column", at: [4, 3], radius: 0.25, base: 0, height: 2, provenance: "proposed" }] });
    try {
      const elevation = bare.project("front");
      const hiddenColumn = withColumn.project("front");
      expect(elevation.edges.length).toBeGreaterThan(0);
      expect(hiddenColumn.edges).toEqual(elevation.edges);
      const perspective = bare.project("human-eye");
      expect(perspective.edges.length).toBeGreaterThan(0);
      expect(perspective.tone.length).toBeGreaterThan(0);
      expect(withColumn.project("human-eye").edges).toEqual(perspective.edges);
      const section = withColumn.project("section", { axis: "z", position: 50, flipped: false });
      expect(planArea(section.cutFill)).toBeGreaterThan(0);
      expect(section.edges).not.toEqual(elevation.edges);
    } finally {
      bare.dispose();
      withColumn.dispose();
    }
  });

  it("draws a gable ridge without the coplanar triangulation seams", () => {
    const { geometry } = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!geometry) throw new Error("Residence fixture did not compile");
    const scene = buildVectorDrawingScene(geometry);
    try {
      const edges = scene.project("top").edges;
      expect(edges.some(([a, b]) => Math.abs(a[0] - b[0]) > 5 && Math.abs(a[1] - b[1]) < 0.001)).toBe(true);
      expect(edges.some(([a, b]) => Math.abs(a[0] - b[0]) > 4 && Math.abs(a[1] - b[1]) > 3)).toBe(false);
    } finally {
      scene.dispose();
    }
  });

  it("draws both pitches of the cut roof and leaves an authored roof opening clear", () => {
    const room = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const roof = { kind: "gable" as const, pitchDeg: 30, slopeAxis: "x" as const };
    const intact = buildVectorDrawingScene({ ...room, roof });
    const opening = buildVectorDrawingScene({ ...room, roof: { ...roof, holes: [[[3, 2], [5, 2], [5, 4], [3, 4]]] } });
    try {
      for (const flipped of [false, true]) {
        const cut = { axis: "z" as const, position: 50, flipped };
        const section = intact.project("section", cut);
        const span = ({ cutEdges }: typeof section) => cutEdges.reduce((total, [a, b]) => total + Math.abs(a[0] - b[0]), 0);
        expect(span(section)).toBeCloseTo(8);
        expect(span(opening.project("section", cut))).toBeCloseTo(6);
        const ridge = Math.max(...section.cutEdges.flatMap((edge) => edge.map((point) => point[1])));
        expect(ridge - section.datumY).toBeCloseTo(3 + 4 * Math.tan(Math.PI / 6));
      }
    } finally {
      intact.dispose();
      opening.dispose();
    }
  });

  it("shows a stairwell without cutting a floor slab across any of three upper flights", () => {
    const fixture = benchmarks[1];
    const { geometry } = compileConstruction(fixture.plan, fixture.sources);
    if (!geometry) throw new Error("Four-storey fixture did not compile");
    const scene = buildVectorDrawingScene(geometry);
    try {
      const { min, max } = scene.bounds;
      const cut = { axis: "x" as const, position: (14 - min.x) / (max.x - min.x) * 100, flipped: false };
      const { cutFill, datumY } = scene.project("section", cut);
      const sectionX = (y: number) => -y - (min.z + max.z) / 2;
      const band = (x: number, y: number): [number, number][][] =>
        [[[x - 0.05, y - 0.05], [x + 0.05, y - 0.05], [x + 0.05, y + 0.05], [x - 0.05, y + 0.05]]];
      expect(geometry.stairs).toHaveLength(3);
      for (const { top } of geometry.stairs ?? []) {
        expect(planArea(polygon.intersection(cutFill, band(sectionX(2.7), datumY + top - 0.12)))).toBe(0);
        expect(planArea(polygon.intersection(cutFill, band(sectionX(2.0), datumY + top - 0.12)))).toBeCloseTo(0.01);
      }
    } finally {
      scene.dispose();
    }
  });

  it("sections a straight flight as a stepped slab with clear space below", () => {
    const model = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const drawing = buildVectorDrawingScene({ ...model, stairs: [{
      id: "straight-flight", label: "Stair", path: [[1, 3], [5, 3]], width: 1, base: 0, top: 2.8, provenance: "proposed",
    }] });
    try {
      const { cutFill, datumY } = drawing.project("section", { axis: "z", position: 50, flipped: false });
      const cx = (drawing.bounds.min.x + drawing.bounds.max.x) / 2;
      const sample = (elevation: number): [number, number][][] => {
        const x = 4.1 - cx, y = datumY + elevation;
        return [[[x - 0.02, y - 0.02], [x + 0.02, y - 0.02], [x + 0.02, y + 0.02], [x - 0.02, y + 0.02]]];
      };
      expect(planArea(polygon.intersection(cutFill, sample(2.1)))).toBeGreaterThan(0);
      expect(planArea(polygon.intersection(cutFill, sample(0.8)))).toBe(0);
    } finally {
      drawing.dispose();
    }
  });

  it.each([
    { size: "A0", orientation: "landscape", scale: 50, width: 1189, height: 841 },
    { size: "A4", orientation: "portrait", scale: 100, width: 210, height: 297 },
  ] as const)("exports the physical $size $orientation page at a fixed scale", async ({ size, orientation, scale, width, height }) => {
    const model = roomFromDimensions({ length: 8, width: 6, height: 3, units: "m" });
    const signal = new AbortController().signal;
    const pdf = Buffer.from(await (await drawingSetPdf(model, "Study", size, orientation, signal, { style: "technical", scale })).arrayBuffer()).toString("latin1");
    const page = pdf.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/);
    expect(Number(page?.[1]) * 25.4 / 72).toBeCloseTo(width, 1);
    expect(Number(page?.[2]) * 25.4 / 72).toBeCloseTo(height, 1);
  });

  it.each([benchmarks[0], benchmarks[2], benchmarks[5]])("exports vector drawings of $id with no embedded raster views", async (fixture) => {
    const plan = fixture.id === "A-residence" ? { ...fixture.plan, roof: { ...fixture.plan.roof,
      drainage: [{ label: "Modelled roof outlet", path: [[1, 1], [1, 0]] as [number, number][] }],
    } } : fixture.plan;
    const { geometry, issues } = compileConstruction(plan, fixture.sources);
    if (!geometry) throw new Error(issues.join(" | "));
    const authored = Geometry.parse({ ...geometry, furniture: [{ id: "desk", label: "Desk", x: 3, y: 2, w: 1.35, d: 0.6, h: 0.75, rotation: 0, color: "#846c4a" }],
      ...(fixture.id === "A-residence" ? { siteEvidence: {
        source: "Authored survey test fixture", provenance: "confirmed", boundary: [[-4, -4], [17, -4], [17, 13], [-4, 13]],
        paths: [{ label: "Measured entry walk", points: [[6, -4], [6, -1]], width: 1.2 }], northDeg: 35,
      } } : {}) });
    const model = fixture.id === "A-residence" ? Geometry.parse(convertGeometry(authored, "mm")) : authored;
    const signal = new AbortController().signal;
    const drawing = await drawingSetPdf(model, fixture.name, "A3", "landscape", signal, {
      style: "technical", ...(fixture.id === "A-residence" ? { scale: 100 } : {}),
    });
    const bytes = Buffer.from(await drawing.arrayBuffer());
    expect(bytes.toString("latin1")).toMatch(/^%PDF-/);
    expect(bytes.toString("latin1")).not.toMatch(/\/Subtype\s*\/Image\b/);
    if (fixture.id === "A-residence") expect(bytes.toString("latin1")).toMatch(/\/Count\s*11\b/);
    expect(bytes.length).toBeGreaterThan(5000);
    const directory = process.env.STUDIO_DRAWING_EVIDENCE;
    if (directory) {
      await mkdir(directory, { recursive: true });
      await writeFile(join(directory, `${fixture.id}.pdf`), bytes);
    }
  }, 30_000);
});
