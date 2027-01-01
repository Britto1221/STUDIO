import { describe, expect, it } from "vitest";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  AiArchitecturalDesignPlanSchema,
  buildBuildingV2Group,
  compileAiPlanToBuildingV2,
  executeArchitectural3DTurn,
  exportBuildingV2Glb,
} from "@/lib/universal-architecture";

function meshNames(group: { traverse: (cb: (o: { name?: string }) => void) => void }): string[] {
  const names: string[] = [];
  group.traverse((o) => {
    if (o.name) names.push(o.name);
  });
  return names;
}

describe("Orientation-Aware Architectural Facade Geometry", () => {
  it("generates vertical fins on the west facade across multiple floors and survives GLB round-trip", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000701",
    });

    const plan = AiArchitecturalDesignPlanSchema.parse({
      title: "West-Shaded Residence",
      arrangement: "courtyard",
      rationale: "Vertical timber fins shade low western afternoon sun.",
      rooms: [{ name: "Living", roomType: "living", floor: 0 }],
      siteAnalysis: { northDirectionDeg: 0 },
      climateStrategy: {
        solarOrientation: "West facade exposed to afternoon sun",
        shadingStrategy: "Vertical fins on west facade",
        simulationPerformed: false,
      },
    });

    const v2 = compileAiPlanToBuildingV2(plan, turn.payload.archSpec);
    expect(v2.orientation?.shadingType).toBe("vertical_fins");
    expect(v2.orientation?.shadedFacades).toEqual(["west"]);

    const names = meshNames(buildBuildingV2Group(v2));
    expect(names.some((n) => n.startsWith("v2-shading-west-f0-vertical_fins-"))).toBe(true);
    expect(names.some((n) => n.startsWith("v2-shading-west-f1-vertical_fins-"))).toBe(true);
    expect(names.some((n) => n.startsWith("v2-shading-east-"))).toBe(false);

    const blob = await exportBuildingV2Glb(v2);
    const gltf = await new GLTFLoader().parseAsync(await blob.arrayBuffer(), "");
    const loadedNames = meshNames(gltf.scene);
    expect(loadedNames.some((n) => n.startsWith("v2-shading-west-f0-vertical_fins-"))).toBe(true);
  });

  it("changes physical shading geometry between overhangs and vertical fins", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000702",
    });

    const basePlan = {
      title: "Shading Comparison",
      arrangement: "clustered" as const,
      rationale: "Compare overhang vs fins.",
      rooms: [{ name: "Living", roomType: "living", floor: 0 }],
    };

    const overhangV2 = compileAiPlanToBuildingV2(
      AiArchitecturalDesignPlanSchema.parse({
        ...basePlan,
        climateStrategy: { shadingStrategy: "Horizontal overhang on south facade" },
      }),
      turn.payload.archSpec,
    );
    const finsV2 = compileAiPlanToBuildingV2(
      AiArchitecturalDesignPlanSchema.parse({
        ...basePlan,
        climateStrategy: { shadingStrategy: "Vertical fins on west facade" },
      }),
      turn.payload.archSpec,
    );

    const overhangNames = meshNames(buildBuildingV2Group(overhangV2));
    const finsNames = meshNames(buildBuildingV2Group(finsV2));
    expect(overhangNames.some((n) => n.includes("overhang"))).toBe(true);
    expect(finsNames.some((n) => n.includes("vertical_fins"))).toBe(true);
  });

  it("leaves geometry unchanged when climate strategy is absent", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000703",
    });
    const plain = compileAiPlanToBuildingV2(
      AiArchitecturalDesignPlanSchema.parse({
        title: "No Climate Strategy",
        arrangement: "clustered",
        rationale: "Plain baseline.",
        rooms: [{ name: "Living", roomType: "living", floor: 0 }],
      }),
      turn.payload.archSpec,
    );
    expect(plain.orientation).toBeUndefined();
    expect(meshNames(buildBuildingV2Group(plain)).some((n) => n.startsWith("v2-shading-"))).toBe(false);
  });
});
