import * as THREE from "three";
import { type ScenePlan } from "./scene-plan";
import { buildSportsCoupeAssembly } from "./vehicle-builder";
import { buildLoungeChairAssembly } from "./furniture-builder";
import { buildPavilionAssembly } from "./pavilion-builder";
import { buildArchitecturalBuildingGroup, deriveArchitecturalModel } from "./architectural-model";

export type General3DCategory = "vehicle" | "furniture" | "architecture";

export function inferCategoryFromPrompt(prompt: string): General3DCategory {
  const lower = prompt.toLowerCase();
  if (/(chair|sofa|table|desk|furniture|armrest|cushion|stool|lamp)/.test(lower)) {
    return "furniture";
  }
  if (/(pavilion|villa|house|building|architecture|roof|column|glazing|room)/.test(lower)) {
    return "architecture";
  }
  return "vehicle";
}

export function buildAssemblyFromPrompt(
  prompt: string,
  options: { paintHex?: string } = {},
): { category: General3DCategory; group: THREE.Group } {
  const category = inferCategoryFromPrompt(prompt);
  switch (category) {
    case "furniture":
      return {
        category,
        group: buildLoungeChairAssembly({ upholsteryHex: options.paintHex }),
      };
    case "architecture":
      return {
        category,
        group: buildPavilionAssembly({ roofHex: options.paintHex }),
      };
    case "vehicle":
    default:
      return {
        category: "vehicle",
        group: buildSportsCoupeAssembly({ paintHex: options.paintHex }),
      };
  }
}

export function buildAssemblyFromScenePlan(
  plan: ScenePlan,
  options: { paintHex?: string } = {},
): THREE.Group {
  if (plan.category === "vehicle") {
    return buildSportsCoupeAssembly({ paintHex: options.paintHex });
  }
  if (plan.category === "residential-architecture" || plan.category === "architectural-interior") {
    const model = deriveArchitecturalModel(plan, { paintHex: options.paintHex });
    return buildArchitecturalBuildingGroup(model, { paintHex: options.paintHex });
  }
  return buildLoungeChairAssembly({ upholsteryHex: options.paintHex });
}
