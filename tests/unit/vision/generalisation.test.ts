import { describe, expect, it } from "vitest";
import { Box3 } from "three";
import { compileAndInspectConstruction } from "@/lib/vision/pipeline";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { applyOperations, changedTargets } from "@/lib/model/operations";
import { heldOutGeneralisationCases } from "../../fixtures/architecture/generalisation";

describe("held-out compositional generalisation & iterative conversational editing", () => {
  for (const testCase of heldOutGeneralisationCases) {
    it(`synthesises held-out composition: ${testCase.id}`, () => {
      const out = compileAndInspectConstruction(testCase.plan, 0);
      expect(out.issues).toEqual([]);
      expect(out.ok).toBe(true);
      if (!out.ok) return;

      expect(out.inspection.ok, JSON.stringify(out.inspection.findings)).toBe(true);
      const scene = buildReferenceScene(out.geometry, { textures: false });
      const bounds = new Box3().setFromObject(scene.object);
      expect(bounds.isEmpty()).toBe(false);
    });
  }

  it("supports sequential conversational edits while keeping confirmed & unrelated architecture intact", () => {
    const library = heldOutGeneralisationCases.find((c) => c.id === "spiral-library-rotunda")!;
    const out = compileAndInspectConstruction(library.plan, 0);
    expect(out.ok).toBe(true);
    if (!out.ok) return;

    // 1. Change dome profile to bulbous onion without touching helical ramp or drum walls
    const dome = out.geometry.forms!.find((f) => f.kind === "component" && f.component.type === "dome")!;
    const domeChanged = applyOperations(out.geometry, [
      { kind: "set_component", formId: dome.id, field: "profile", option: "onion", acknowledge: true },
    ]);
    expect(domeChanged.ok).toBe(true);
    if (!domeChanged.ok) return;
    expect(changedTargets(out.geometry, domeChanged.model)).toEqual([dome.id]);

    // 2. Extend an arena's seating tiers cleanly while leaving masts & canopy intact
    const arena = heldOutGeneralisationCases.find((c) => c.id === "asymmetric-suspended-stadium")!;
    const arenaCompiled = compileAndInspectConstruction(arena.plan, 0);
    expect(arenaCompiled.ok).toBe(true);
    if (!arenaCompiled.ok) return;
    const seating = arenaCompiled.geometry.forms!.find((f) => f.kind === "component" && f.component.type === "seating")!;
    const expandedSeating = applyOperations(arenaCompiled.geometry, [
      { kind: "set_component", formId: seating.id, field: "rows", value: 14, acknowledge: true },
    ]);
    expect(expandedSeating.ok).toBe(true);
    if (!expandedSeating.ok) return;
    expect(changedTargets(arenaCompiled.geometry, expandedSeating.model)).toEqual([seating.id]);

    // 3. Add a detached reading wing behind the terraced palace without affecting the palace walls
    const palace = heldOutGeneralisationCases.find((c) => c.id === "terraced-courtyard-palace")!;
    const palaceCompiled = compileAndInspectConstruction(palace.plan, 0);
    expect(palaceCompiled.ok).toBe(true);
    if (!palaceCompiled.ok) return;
    const withWing = applyOperations(palaceCompiled.geometry, [{
      kind: "add_mass",
      id: "rear-archive",
      label: "Rear Archive",
      outline: [[-8, 12], [8, 12], [8, 19], [-8, 19]],
      roof: "flat",
    }]);
    expect(withWing.ok).toBe(true);
    if (!withWing.ok) return;
    expect(changedTargets(palaceCompiled.geometry, withWing.model).every((id) => id.startsWith("rear-archive"))).toBe(true);
  });
});
