import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { SketchModel } from "@/lib/vision/schemas";
import { buildingFromSketch } from "@/lib/geometry/building";

// Geometric uncertainty of a built model. It describes how far the geometry can be trusted, and it is kept apart
// from what a renderer draws: an uncertain element is still a modelled element, never an "undrawn" one.

const model = SketchModel.parse(trace.model);
const result = buildingFromSketch(model, [trace.aspect]);
const g = result.geometry!;

describe("geometric uncertainty of a built model", () => {
  it("gives every slab, stair, pergola and column an entry, unless it is confirmed", () => {
    const provenanced = [...g.slabs!, ...g.stairs!, ...g.pergolas!, ...g.columns!];
    const listed = new Set(g.uncertainty!.map((item) => item.elementId));
    for (const item of provenanced) {
      expect(listed.has(item.id)).toBe(item.provenance !== "confirmed");
    }
  });

  it("gives an element traced from the drawing medium uncertainty, not high", () => {
    const traced = g.uncertainty!.filter((item) => g.slabs!.some((s) => s.id === item.elementId && s.provenance === "observed"));
    expect(traced.length).toBeGreaterThan(0);
    expect(traced.every((item) => item.level === "medium")).toBe(true);
  });

  it("describes no element as undrawn or not drawn", () => {
    for (const item of g.uncertainty!) expect(item.reason).not.toMatch(/undrawn|not drawn/i);
  });

  it("a space the student confirmed carries no uncertainty entry", () => {
    const confirmed = SketchModel.parse({
      ...trace.model,
      spaces: trace.model.spaces.map((space) => (space.id === "art_room" ? { ...space, provenance: "confirmed" } : space)),
    });
    const out = buildingFromSketch(confirmed, [trace.aspect]).geometry!;
    expect(out.slabs!.find((s) => s.spaceId === "art_room")!.provenance).toBe("confirmed");
    expect(out.uncertainty!.some((item) => item.elementId === "art_room.slab")).toBe(false);
  });
});

describe("evidence and associations of walls and openings", () => {
  it("gives every unconfirmed wall and opening an uncertainty that names what is assumed", () => {
    const listed = new Map(g.uncertainty!.map((item) => [item.elementId, item]));
    for (const wall of g.walls.filter((w) => w.provenance !== "confirmed")) expect(listed.get(wall.id)?.reason).toMatch(/thickness and height are assumed/);
    for (const opening of g.openings) expect(listed.get(opening.id)?.reason).toMatch(/height and sill are assumed/);
  });

  it("links every wall, slab and opening to the reference its outline came from", () => {
    const linked = new Set(g.sourceLinks!.map((item) => item.elementId));
    for (const id of [...g.walls.map((w) => w.id), ...g.slabs!.map((s) => s.id), ...g.openings.map((o) => o.id)]) expect(linked.has(id)).toBe(true);
  });

  it("puts every wall, slab and opening on a storey, and lists each room with its walls", () => {
    const levels = new Set(g.levels!.map((level) => level.id));
    for (const item of [...g.walls, ...g.slabs!, ...g.openings]) expect(levels.has(item.levelId!)).toBe(true);
    const art = g.rooms!.find((room) => room.id === "art_room")!;
    expect(art.slabId).toBe("art_room.slab");
    expect(art.wallIds.length).toBeGreaterThanOrEqual(24);
  });

  it("groups the walls of a curved room into one curve", () => {
    const curve = g.walls.filter((w) => w.spaceId === "art_room").map((w) => w.curveId);
    expect(new Set(curve)).toEqual(new Set(["art_room.curve"]));
  });
});
