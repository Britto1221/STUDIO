import { describe, expect, it } from "vitest";
import catalogue from "@/lib/architecture/data/monuments-of-india.json";
import { expandConcept } from "@/lib/architecture/knowledge";
import { MONUMENT_SOURCE_REVISION, retrieveMonuments } from "@/lib/architecture/monuments";
import { deriveKnowledgeContext } from "@/lib/vision/pipeline";
import { executeArchitecturalTool } from "@/lib/vision/tools";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";

describe("monument reference integration", () => {
  it("preserves all unique entries from the pinned catalogue and avoids generic matches", () => {
    expect(catalogue).toHaveLength(225);
    expect(new Set(catalogue.map(({ id }) => id)).size).toBe(225);
    expect(retrieveMonuments("Design a temple")).toEqual([]);
  });

  it("retrieves named anatomy with attribution and maps it to buildable Studio concepts", () => {
    const [taj] = retrieveMonuments("A pavilion inspired by the Taj Mahal");
    expect(taj.source).toContain(MONUMENT_SOURCE_REVISION);
    expect(taj.components.map(({ conceptId }) => conceptId)).toContain("chhatri");
    const assembly = expandConcept({ concept: "chhatri", label: "Corner kiosk", at: [0, 0], size: 3, level: 0 });
    if (!assembly.ok) throw new Error(assembly.message);
    const plan = ConstructionPlan.parse({ title: "Monument component study", references: [],
      levels: [{ name: "Ground", height: 3, slabThickness: 0.3, perimeter: [[-6, -6], [6, -6], [6, 6], [-6, 6]].map((at) => ({ at, thickness: 0.4 })) }],
      roof: { kind: "flat", pitchDeg: 0 }, materials: { floor: "#cccccc", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
      components: assembly.components, assumptions: [] });
    const result = compileConstruction(plan, 0);
    expect(result.issues).toEqual([]);
    expect(result.geometry?.forms?.length).toBeGreaterThan(1);
    const context = deriveKnowledgeContext({ text: "A pavilion inspired by the Taj Mahal" });
    expect(context.knowledgeDigest).toContain("Taj Mahal");
    expect(context.knowledgeDigest).toContain("not independently verified");
    const tool = executeArchitecturalTool("retrieve_architectural_knowledge", { query: "Taj Mahal" }, { sourceCount: 0 });
    expect(tool.ok).toBe(true);
    if (tool.ok) expect(JSON.stringify(tool.data)).toContain("chhatri");
  });

});
