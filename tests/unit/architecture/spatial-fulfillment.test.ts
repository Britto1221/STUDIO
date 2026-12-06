import { describe, expect, it } from "vitest";
import { convertGeometry } from "@/lib/geometry/units";
import { floorAreaSqm } from "@/lib/geometry/floor-area";
import { compileConstruction } from "@/lib/vision/construction";
import { evaluateSpatialFulfillment, SpatialProgram } from "@/lib/vision/spatial-program";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { applyOperations } from "@/lib/model/operations";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

describe("spatial fulfilment", () => {
  it("does not mistake seating, a bridge, or a glazed wall for a vertical route or entrance", () => {
    const result = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!result.geometry) throw new Error("Fixture has no geometry");
    const program = SpatialProgram.parse({
      typology: "library", intent: "Two floors", siteContext: "Urban site",
      spaces: [0, 1].map((level) => ({ id: `floor-${level}`, name: `Floor ${level}`, category: level ? "program" : "arrival",
        zone: "public", level, targetAreaM2: 20, daylight: "filtered", acoustics: "buffered" })),
      circulation: { primarySpine: "Lobby", verticalCores: ["stair"], entrances: ["Lobby"] },
      hierarchy: { level1Site: "Site", level2Massing: "Mass", level3Structure: "Frame", level4Envelope: "Walls", level5Detailing: "Finish" },
    });
    const model = { ...result.geometry, levels: [], stairs: [], openings: [],
      walls: result.geometry.walls.map((wall) => ({ ...wall, glazed: true })),
      forms: (["seating", "bridge"] as const).map((role) => ({ id: role, label: role, role, kind: "sweep" as const,
        base: 0, provenance: "proposed" as const, spine: { curve: "polyline" as const, points: [[0, 0], [5, 0]] as [[number, number], [number, number]] }, width: 1, height: 1 })) };
    const findings = evaluateSpatialFulfillment(program, model).findings;
    expect(findings.map((finding) => finding.category)).toEqual(expect.arrayContaining(["blocked-circulation", "opening-host", "inconsistent-levels"]));
  });

  it("unions overlapping plates per elevation, fills covered voids, and counts distinct floors", () => {
    const result = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!result.geometry?.slabs?.length) throw new Error("Fixture has no floor slab");
    const slab = result.geometry.slabs[0];
    const rect = (x1: number, y1: number, x2: number, y2: number): [number, number][] => [[x1,y1],[x2,y1],[x2,y2],[x1,y2]];
    const model = { ...result.geometry, slabs: [
      { ...slab, outline: rect(0, 0, 10, 10), holes: [rect(2, 2, 4, 4)], base: 0 },
      { ...slab, id: "overlap", outline: rect(3, 0, 13, 10), holes: [], base: 0 },
      { ...slab, id: "upper", outline: rect(0, 0, 10, 10), holes: [], base: 3 },
      { ...slab, id: "roof", role: "roof" as const, outline: rect(0, 0, 10, 10), base: 6 },
    ] };
    // Ground: union 130 minus the 2 m² part of the void not covered by the second plate; upper: 100.
    expect(floorAreaSqm(model)).toBe(228);
    expect(floorAreaSqm(convertGeometry(model, "mm"))).toBeCloseTo(228);
  });

  it("subtracts courtyard voids, converts model units and reports insufficient area", () => {
    const result = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!result.geometry?.slabs?.length) throw new Error("Fixture has no floor slab");
    const model = {
      ...result.geometry,
      slabs: [{ ...result.geometry.slabs[0], outline: [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][],
        holes: [[[1, 1], [9, 1], [9, 9], [1, 9]] as [number, number][]] }],
    };
    const program = SpatialProgram.parse({
      typology: "gallery", intent: "Gallery around a courtyard", siteContext: "Urban site",
      spaces: [{ id: "gallery", name: "Gallery", category: "program", zone: "public", level: 0,
        targetAreaM2: 120, daylight: "filtered", acoustics: "buffered" }],
      circulation: { primarySpine: "Entry route", verticalCores: [], entrances: ["Entry"] },
      hierarchy: { level1Site: "Site", level2Massing: "Court", level3Structure: "Frame", level4Envelope: "Walls", level5Detailing: "Finish" },
    });
    const metres = evaluateSpatialFulfillment(program, model);
    const millimetres = evaluateSpatialFulfillment(program, convertGeometry(model, "mm"));
    expect(metres.coverageRatio).toBe(0.3); // (100 - 64) / 120
    expect(millimetres.coverageRatio).toBe(metres.coverageRatio);
    expect(metres.ok).toBe(false);
    expect(metres.findings.some((finding) => finding.category === "spatial-proportion")).toBe(true);
    const boundary = evaluateSpatialFulfillment({ ...program, spaces: [{ ...program.spaces[0], targetAreaM2: 104 }] }, model);
    expect(boundary.coverageRatio).toBe(0.35);
    expect(boundary.findings.some((finding) => finding.category === "spatial-proportion")).toBe(true);
    const sufficientPlate = { ...program, spaces: [{ ...program.spaces[0], targetAreaM2: 30 }] };
    expect(evaluateSpatialFulfillment(sufficientPlate, model).findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ message: expect.stringContaining("without a matching enclosed room") }),
    ]));
    const withRoom = { ...model, rooms: [{ id: "gallery-room", label: " Gallery ", levelId: model.levels![0].id,
      slabId: model.slabs[0].id, wallIds: [], provenance: "proposed" as const }] };
    expect(evaluateSpatialFulfillment(sufficientPlate, withRoom).spaces[0].missing).toContain("enclosed room on the planned storey");
  });

  it("checks separate rooms, their actual connecting door and furnishings on the canonical model", () => {
    const rect = (x: number, end: number): [number, number][] => [[x, 0], [end, 0], [end, 6], [x, 6]];
    const plan = ConstructionPlan.parse({ title: "Two-room studio", references: [], assumptions: [],
      levels: [{ name: "Ground", height: 4, slabThickness: 0.2,
        perimeter: rect(0, 12).map((at, i) => ({ at, thickness: 0.2,
          ...(i === 0 ? { openings: [{ kind: "door", offset: 2, width: 1.2, height: 2.1, sill: 0 }] } : {}) })),
        partitions: [{ a: [6, 0], b: [6, 6], thickness: 0.15 }],
        rooms: [{ spaceId: "arrival", label: "Arrival", outline: rect(0, 6) }] }],
      roof: { kind: "flat", pitchDeg: 0 }, materials: { roof: "#ffffff", floor: "#bbbbbb", walls: "#dddddd", ceiling: "#ffffff" } });
    const { geometry } = compileConstruction(plan, 0);
    if (!geometry) throw new Error("The structure did not compile");
    const program = SpatialProgram.parse({ typology: "Workshop", intent: "Arrival and quiet studio", siteContext: "Infill",
      spaces: ["arrival", "studio"].map((id) => ({ id, name: id, category: id === "arrival" ? "arrival" : "program",
        zone: "public", level: 0, targetAreaM2: 30, minHeightM: 3, daylight: "filtered", acoustics: "buffered",
        ...(id === "arrival" ? { adjacentTo: ["studio"] } : { interiorElements: ["Work bench"] }) })),
      circulation: { primarySpine: "Arrival", verticalCores: [], entrances: ["Street"] },
      hierarchy: { level1Site: "Infill", level2Massing: "Single storey", level3Structure: "Walls", level4Envelope: "Brick", level5Detailing: "Timber" } });
    expect(evaluateSpatialFulfillment(program, geometry).ok).toBe(false);
    const revised = applyOperations(geometry, [{ kind: "add_opening", wallId: "level-1-wall-5", openingKind: "door", width: 1.2, height: 2.1, offset: 2, sill: 0 },
      { kind: "add_room", name: "Studio", programSpaceId: "studio", outline: rect(6, 12), levelId: "level-1" }]);
    if (!revised.ok) throw new Error(JSON.stringify(revised.refusals));
    expect(revised.model.walls).toEqual(geometry.walls);
    expect(evaluateSpatialFulfillment(program, revised.model).spaces.map(({ missing }) => missing)).toEqual([[], ["interior element Work bench"]]);
    const furnished = { ...revised.model, furniture: [{ id: "bench", label: "Work bench", x: 9, y: 3, w: 2, d: 0.7, h: 0.9, rotation: 0, color: "#bbbbbb" }] };
    expect(evaluateSpatialFulfillment(program, convertGeometry(furnished, "mm"))).toMatchObject({ ok: true,
      spaces: [{ roomId: "room-1", areaM2: 36, missing: [] }, { roomId: "room-2", areaM2: 36, missing: [] }] });
    expect(evaluateSpatialFulfillment(program, { ...furnished, walls: furnished.walls.filter(({ id }) => id !== "level-1-wall-5") }).ok).toBe(false);
  });
});
