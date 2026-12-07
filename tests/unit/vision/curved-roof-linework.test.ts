import { expect, it } from "vitest";
import { buildVectorDrawingScene } from "@/features/vision/sheets/vector-projection";
import { applyOperations } from "@/lib/model/operations";
import { compileConstruction } from "@/lib/vision/construction";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { exteriorFinalGate } from "../../fixtures/architecture/exterior-final-gate";

it("retains the smooth barrel roof silhouette and suppresses long diagonal tessellation edges", () => {
  const { plan, operations } = exteriorFinalGate[0];
  const compiled = compileConstruction(plan, 0);
  expect(compiled.geometry).toBeDefined();
  const developed = applyOperations(compiled.geometry!, operations, { provenance: "proposed" });
  if (!developed.ok) throw new Error(developed.refusals.map(({ message }) => message).join(" | "));
  const scene = buildVectorDrawingScene(developed.model, new Set(["studio-atelier-roof-form"]));
  try {
    const p = scene.project("human-eye", undefined, undefined, true);
    const endPanel = p.edges.filter(([a, b]) => a[0] > 0.6 && b[0] > 0.6 && a[1] > 0.1 && b[1] > 0.1 && Math.abs(a[0] - b[0]) > 0.03);
    expect(endPanel).toHaveLength(1);
    expect(p.silhouetteEdges.length).toBeGreaterThan(50);
    expect(p.hatchEdges).toEqual([]);
    scene.hideRoof();
    expect(scene.project("human-eye").edges).toEqual([]);
  } finally {
    scene.dispose();
  }
});

it("compares a print works concept before any later work is staged", () => {
  const source = exteriorFinalGate[0];
  const ctx: ArchitecturalToolContext = { sourceCount: 0, plan: source.plan,
    spatialProgram: { typology: source.plan.title, intent: source.plan.design.intent,
      siteContext: "Concept site without survey", spaces: source.programme.map((room) => ({ ...room, level: 0, acoustics: "buffered", provenance: "proposed" })),
      circulation: { primarySpine: "Public forecourt to primary hall", verticalCores: [], entrances: ["Main entrance"] },
      hierarchy: { level1Site: "Forecourt", level2Massing: "Primary hall", level3Structure: "Shelter supports", level4Envelope: "Wall and roof", level5Detailing: "Thresholds" } } };
  const result = executeArchitecturalTool("explore_architectural_concepts", { options: [
    { name: "Principal public hall", rationale: "Develop the principal room first.", changes: {} },
    { name: "Separate consultation pavilion", rationale: "Place an additional detached consultation room.", changes: { masses: [
      { label: "Detached consultation pavilion", outline: [[-30, 2], [-24, 1], [-23, 8], [-29, 9]], from: 0, to: 0, detached: true },
    ] } },
  ] }, ctx);
  expect(result.ok, JSON.stringify(result)).toBe(true);
});
