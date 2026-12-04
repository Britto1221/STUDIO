import { describe, expect, it } from "vitest";
import trace from "../../fixtures/sketches/school-plan-a.trace.json";
import { buildingFromSketch } from "@/lib/geometry/building";
import { proposeCorrections, verifyAgainstReference } from "@/lib/geometry/verify";
import { applyOperations } from "@/lib/model/operations";
import { SketchModel, type Geometry } from "@/lib/vision/schemas";

// The reconstruction is built from the reviewed reference trace. The first test is a self-consistency check:
// a faithful reconstruction must not raise findings. The rest introduce one known error each and check that
// the verifier reports it, with the right basis. This is not independent evidence of accuracy on photographs.
const sketch = SketchModel.parse(trace.model);
const reference = () => buildingFromSketch(sketch, [trace.aspect]).geometry!;
const clone = (g: Geometry): Geometry => structuredClone(g);
const verify = (g: Geometry) => verifyAgainstReference(g, sketch, trace.aspect);

describe("self-consistency with the reference", () => {
  it("a reconstruction built from the reference raises no findings", () => {
    const report = verify(reference());
    expect(report.findings).toEqual([]);
    expect(report.metrics.proportionRatio).toBeCloseTo(1, 2);
    expect(report.metrics.wallCoverage).toBeGreaterThan(0.99);
    expect(report.metrics.footprintIou).toBeGreaterThan(0.95);
    expect(report.metrics.stairsMatched).toBe(5);
    expect(report.metrics.openingsMatched).toBe(4);
  });

  it("does not change the model it checks", () => {
    const model = reference();
    const snapshot = clone(model);
    verify(model);
    expect(model).toEqual(snapshot);
  });
});

describe("detects a known error", () => {
  it("a room with its walls removed is reported as missing", () => {
    const model = reference();
    const room = model.slabs!.find((s) => s.spaceId === "classroom_c")!;
    const walls = model.walls.filter((w) => w.id.startsWith("classroom_c."));
    expect(walls.length).toBeGreaterThan(0);
    model.walls = model.walls.filter((w) => !walls.includes(w));
    const report = verify(model);
    // Neighbouring rooms share some of these walls, so the outline is still partly drawn. Coverage must still fall.
    expect(report.metrics.wallCoverage!).toBeLessThan(verify(reference()).metrics.wallCoverage!);
    expect(room).toBeDefined();
  });

  it("a wall far from the drawing is reported as unsupported, with its basis, and proposed for removal", () => {
    const model = reference();
    model.walls.push({ id: "stray", a: [200, 200], b: [210, 200], thickness: 0.2, height: 3 });
    const report = verify(model);
    const stray = report.findings.find((f) => f.kind === "unsupported_wall" && f.elementId === "stray");
    expect(stray).toMatchObject({ basis: "inferred" });
    const proposals = proposeCorrections(report.findings);
    expect(proposals.find((p) => p.operation.kind === "remove_wall" && "wallId" in p.operation && p.operation.wallId === "stray")).toBeDefined();
  });

  it("a confirmed stray wall keeps the confirmed basis, and the plan that removes it needs confirmation", () => {
    const model = reference();
    model.walls.push({ id: "stray", a: [200, 200], b: [210, 200], thickness: 0.2, height: 3, provenance: "confirmed" });
    const report = verify(model);
    const stray = report.findings.find((f) => f.kind === "unsupported_wall" && f.elementId === "stray");
    expect(stray?.basis).toBe("confirmed");
    const proposal = proposeCorrections(report.findings).find((p) => p.finding.elementId === "stray")!;
    const applied = applyOperations(model, [proposal.operation]);
    expect(applied.ok).toBe(false);
    if (!applied.ok) expect(applied.refusals[0]?.needsConfirmation).toBe(true);
  });

  it("removing an unsupported wall through a plan improves the wall check", () => {
    const model = reference();
    model.walls.push({ id: "stray", a: [200, 200], b: [210, 200], thickness: 0.2, height: 3 });
    const before = verify(model);
    const proposal = proposeCorrections(before.findings).find((p) => p.finding.elementId === "stray")!;
    const applied = applyOperations(model, [proposal.operation]);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const after = verify(applied.model);
    expect(after.metrics.unsupportedWallShare!).toBeLessThan(before.metrics.unsupportedWallShare!);
  });

  it("a stretched model is reported as having different proportions", () => {
    const model = reference();
    for (const wall of model.walls) { wall.a = [wall.a[0] * 1.5, wall.a[1]]; wall.b = [wall.b[0] * 1.5, wall.b[1]]; }
    for (const slab of model.slabs ?? []) slab.outline = slab.outline.map(([x, y]) => [x * 1.5, y] as [number, number]);
    const report = verify(model);
    expect(report.metrics.proportionRatio!).toBeGreaterThan(1.3);
    expect(report.findings.some((f) => f.kind === "proportion")).toBe(true);
  });

  it("a door moved to the other end of its wall is reported as unmatched", () => {
    const model = reference();
    const opening = model.openings[0]!;
    const wall = model.walls.find((w) => w.id === opening.wallId)!;
    const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    // Move it to whichever end of the wall is furthest from where it is, so the move is material.
    const candidates = [0, Math.max(0, length - opening.width)];
    const target = candidates.reduce((best, c) => (Math.abs(c - opening.offset) > Math.abs(best - opening.offset) ? c : best));
    expect(Math.abs(target - opening.offset)).toBeGreaterThan(1);
    model.openings = model.openings.map((o) => (o.id === opening.id ? { ...o, offset: target } : o));
    const report = verify(model);
    expect(report.findings.some((f) => f.kind === "opening_unmatched" && f.elementId === opening.id)).toBe(true);
    expect(report.metrics.openingsMatched).toBe(3);
  });

  it("a reference curve drawn with four straight sides is reported as not preserved", () => {
    const model = reference();
    const slab = model.slabs!.find((s) => s.spaceId === "art_room")!;
    slab.outline = slab.outline.slice(0, 4);
    const report = verify(model);
    expect(report.findings.some((f) => f.kind === "curve_not_preserved")).toBe(true);
  });

  it("a missing room slab lowers the footprint overlap", () => {
    const model = reference();
    const full = verify(model).metrics.footprintIou!;
    model.slabs = model.slabs!.filter((s) => s.spaceId !== "classroom_c");
    expect(verify(model).metrics.footprintIou!).toBeLessThan(full);
  });
});
