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
