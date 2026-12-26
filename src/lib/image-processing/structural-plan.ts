import type { Analysis, TaskMode } from "@/lib/vision/schemas";
import type { Pt } from "./ops";
import type { StageAResult, WallGraphResult } from "./wall-extraction";

/** sketch_clean: a phone photo of paper with the surroundings and ruled lines removed. */
export type StructuralRole = "sketch_clean" | "cleaned" | "line_art" | "edge_map" | "straight_lines";
export type StructuralLine = { from: Pt; to: Pt };
export type StructuralEvidence = {
  source: "opencv" | "canvas";
  references: StructuralRole[];
  straightLineCount?: number;
  lines?: StructuralLine[];
  wallGraph?: WallGraphResult;
  wallFilterMetrics?: StageAResult["metrics"];
  majorContourCount?: number;
  relativeDepthAvailable?: boolean;
  /** What the sketch clean-up found on a photographed sheet. */
  sketch?: { ruledLinesRemoved: boolean; ruledLineSpacingPx?: number; surroundingsRemoved: boolean; perspectiveCorrected: boolean };
};

export type ImageKind = Analysis["imageKind"];

export function suggestStructuralReferences(kind: ImageKind, mode?: TaskMode): StructuralRole[] {
  switch (kind) {
    // sketch_clean only produces an output when the image really is a photographed sheet,
    // so CAD exports and scans pass through unchanged.
    case "floor_plan":
    case "site_plan":
    case "landscape_layout":
      return ["sketch_clean", "line_art"];
    case "hand_sketch":
    case "concept_sketch":
    case "furniture_sketch":
      return ["sketch_clean", "cleaned", "line_art"];
    case "elevation":
    case "section":
      return ["sketch_clean", "edge_map", "straight_lines"];
    case "model_screenshot":
      return ["edge_map"];
    case "render":
    case "interior_photo":
    case "exterior_photo":
      return mode === "correct_errors" || mode === "change_material" ? ["edge_map"] : [];
    // Not yet identified: a phone photo of a notebook still gets its cleaned sketch; anything else passes through.
    case "other":
      return ["sketch_clean"];
    default:
      return [];
  }
}

export function supportsRelativeDepth(kind?: ImageKind): boolean {
  return kind === "render" || kind === "interior_photo" || kind === "exterior_photo" || kind === "model_screenshot";
}
