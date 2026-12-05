import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { assessDesign } from "@/lib/architecture/assess";
import { findConcepts } from "@/lib/architecture/knowledge";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { validateGeometry } from "@/lib/geometry/validate";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { completionBenchmarks } from "../../fixtures/architecture/completion";

// Design completion from incomplete inputs: only the front (or a plan and the front) is drawn. Each plan must
// compile, develop every undrawn side it does not declare plain, and pass the design checks with no issue.
describe.each(completionBenchmarks)("completion $id: $name", ({ plan, sources, truth }) => {
  const model = () => {
    const parsed = ConstructionPlan.parse(plan);
    const result = compileConstruction(parsed, sources);
    expect(result.issues).toEqual([]);
    return result.geometry!;
  };

  it("compiles to a valid model of the intended size", () => {
    const geometry = model();
    expect(validateGeometry(geometry).ok).toBe(true);
    expect(geometry.forms?.length ?? 0).toBe(truth.forms);
    const box = new THREE.Box3().setFromObject(buildReferenceScene(geometry, { textures: false }).object);
    const size = box.getSize(new THREE.Vector3());
    expect(box.max.y).toBeGreaterThanOrEqual(truth.height[0]);
    expect(box.max.y).toBeLessThanOrEqual(truth.height[1]);
    expect(size.x).toBeGreaterThanOrEqual(truth.width[0]);
    expect(size.x).toBeLessThanOrEqual(truth.width[1]);
  });

  it("develops the undrawn sides as marked proposals and passes the design checks", () => {
    const geometry = model();
    const proposed = geometry.openings.filter(({ provenance }) => provenance === "proposed");
    expect(proposed.length).toBeGreaterThan(0);
    for (const opening of proposed) {
      expect(geometry.uncertainty!.find(({ elementId }) => elementId === opening.id)?.reason).toMatch(/Developed from the front elevation/);
    }
    // Drawn openings stay as drawn: no drawn opening is reclassified.
    expect(geometry.openings.filter(({ provenance }) => provenance === "observed").length).toBeGreaterThan(0);
    const { findings } = assessDesign(geometry);
    expect(findings.filter(({ level }) => level === "issue")).toEqual([]);
    expect(findings.filter(({ kind }) => kind === "foreign")).toEqual([]);
    expect(geometry.design?.styles).toEqual(plan.design!.styles);
  });
});

// The same benchmark requests, as an architect and as a student without the vocabulary would phrase them.
describe("benchmark requests in professional and ordinary language", () => {
  it.each([
    ["Mughal tomb with a pishtaq, chhatris and an onion dome", ["mughal", "pishtaq", "chhatri", "onion-dome"]],
    ["a white tomb with a big bulbous dome, small domed pavilions on the corners and tall thin towers", ["onion-dome", "chhatri", "minaret"]],
    ["Ottoman mosque with a central dome, pendentives and pencil minarets", ["ottoman", "pendentive", "minaret"]],
    ["courtyard mosque with arcades, a riwaq and a fountain", ["courtyard", "arcade"]],
    ["neoclassical hall with an ionic portico, entablature and pediment", ["neoclassical", "ionic", "portico", "entablature", "pediment"]],
    ["a columned porch with a triangular roof end in front", ["portico", "pediment"]],
    ["Gothic church with lancet arches, tracery, ribbed vaults and flying buttresses", ["gothic", "lancet-arch", "tracery", "ribbed-vault", "flying-buttress"]],
    ["a church with pointy arches and those arched supports on the outside", ["pointed-arch", "flying-buttress"]],
    ["Art Deco tower with setbacks and a spire", ["art-deco", "setback", "spire"]],
    ["Brutalist institute in exposed concrete with brise-soleil and a cantilever", ["brutalism", "exposed-concrete", "brise-soleil", "cantilever"]],
    ["a raw concrete building with deep sun breakers and an overhanging top block", ["exposed-concrete", "brise-soleil", "overhang"]],
    ["tropical school with louvres, deep eaves and cross ventilation", ["tropical", "louvers"]],
    ["a freeform cultural centre with a shell roof", ["cultural-centre", "shell-structure"]],
    ["a twisting tower", ["twisted-form"]],
  ])("%s", (text, expected) => {
    expect(findConcepts(text).map(({ concept }) => concept.id)).toEqual(expect.arrayContaining(expected));
  });
});
