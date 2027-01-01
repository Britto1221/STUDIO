import type { HeritageEditability, SemanticArchitecturalComponent } from "./asset-types";

export function classifyAssetEditability(
  components: readonly SemanticArchitecturalComponent[],
  mode?: "visual-only" | "reference-only",
): HeritageEditability {
  if (mode === "reference-only") return "reference-only";
  if (mode === "visual-only") return "visual-only";
  if (components.length === 0) return "mesh-only";
  const editableCount = components.filter((c) => c.editable).length;
  if (editableCount === 0) return "mesh-only";
  if (editableCount === components.length) return "fully-editable";
  return "partially-editable";
}

export function canEditComponentProperty(
  component: SemanticArchitecturalComponent,
  property: SemanticArchitecturalComponent["editableProperties"][number],
): { allowed: boolean; reason?: string } {
  if (!component.editable) {
    return {
      allowed: false,
      reason: `Component "${component.name}" (${component.kind}) is ${component.editable ? "editable" : "not semantically editable"}.`,
    };
  }
  if (!component.editableProperties.includes(property)) {
    return {
      allowed: false,
      reason: `Property "${property}" is not editable on "${component.name}". Supported: ${component.editableProperties.join(", ")}.`,
    };
  }
  return { allowed: true };
}
