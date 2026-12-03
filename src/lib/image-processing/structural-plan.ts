import type { Analysis, TaskMode } from "@/lib/vision/schemas";
import type { Pt } from "./ops";

export type StructuralRole = "cleaned" | "line_art" | "edge_map" | "straight_lines";
export type StructuralLine = { from: Pt; to: Pt };
export type StructuralEvidence = {
  source: "opencv" | "canvas";
  references: StructuralRole[];
  straightLineCount?: number;
  lines?: StructuralLine[];
  majorContourCount?: number;
  relativeDepthAvailable?: boolean;
};

export type ImageKind = Analysis["imageKind"];

export function suggestStructuralReferences(kind: ImageKind, mode?: TaskMode): StructuralRole[] {
  switch (kind) {
    case "floor_plan":
    case "site_plan":
    case "landscape_layout":
      return ["line_art"];
    case "hand_sketch":
    case "concept_sketch":
    case "furniture_sketch":
      return ["cleaned", "line_art"];
    case "elevation":
    case "section":
      return ["edge_map", "straight_lines"];
    case "model_screenshot":
      return ["edge_map"];
    case "render":
    case "interior_photo":
    case "exterior_photo":
      return mode === "correct_errors" || mode === "change_material" ? ["edge_map"] : [];
    default:
      return [];
  }
}

export function supportsRelativeDepth(kind?: ImageKind): boolean {
  return kind === "render" || kind === "interior_photo" || kind === "exterior_photo" || kind === "model_screenshot";
}
