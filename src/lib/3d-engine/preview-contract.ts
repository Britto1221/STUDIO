/**
 * Studio 3D preview contract inspired by the confirmed Claude Desktop modelWorker
 * design (GLB/GLTF/OBJ/STL import, OffscreenCanvas lifecycle, complexity budgets).
 *
 * IMPORTANT: This is ONLY the viewer/import contract for pathway A (visual_3d).
 * Pathway B (architectural_3d) uses Studio's deterministic scene graph, constraints,
 * and shared geometry operation engine (src/lib/model/operations.ts).
 */

export const PREVIEW_BUDGETS = {
  maxFileBytes: 26_214_400, // 25 MiB
  maxDrawCalls: 10_000,
  maxTriangles: 3_000_000,
  maxInstances: 100_000,
  maxGeometryTextureBytes: 268_435_456, // 256 MiB
} as const;

export type SupportedPreviewFormat = "glb" | "gltf" | "obj" | "stl";

export type PreviewRefusalReason =
  | "too_large"
  | "too_complex"
  | "compressed"
  | "other_files"
  | "invalid"
  | "empty"
  | "timed_out"
  | "no_graphics"
  | "load_failed";

export type PreviewWorkerEvent =
  | { type: "open" }
  | { type: "ready" }
  | { type: "load"; format: SupportedPreviewFormat; byteLength: number }
  | { type: "loaded"; triangles: number; width: number; height: number; depth: number; drawCalls: number }
  | { type: "refused"; reason: PreviewRefusalReason; message: string }
  | { type: "view"; mode: "orbit" | "pan" | "zoom" | "reset" }
  | { type: "drawn" }
  | { type: "no_graphics" };

export interface ModelComplexityMetrics {
  byteLength: number;
  triangles: number;
  drawCalls: number;
  instances: number;
  geometryTextureBytes: number;
}

export function validatePreviewBudget(
  metrics: ModelComplexityMetrics,
): { ok: true } | { ok: false; reason: PreviewRefusalReason; message: string } {
  if (metrics.byteLength <= 0) {
    return { ok: false, reason: "empty", message: "Model file is empty." };
  }
  if (metrics.byteLength > PREVIEW_BUDGETS.maxFileBytes) {
    return {
      ok: false,
      reason: "too_large",
      message: `Model file exceeds the 25 MiB preview limit (${metrics.byteLength} bytes).`,
    };
  }
  if (
    metrics.triangles > PREVIEW_BUDGETS.maxTriangles ||
    metrics.drawCalls > PREVIEW_BUDGETS.maxDrawCalls ||
    metrics.instances > PREVIEW_BUDGETS.maxInstances ||
    metrics.geometryTextureBytes > PREVIEW_BUDGETS.maxGeometryTextureBytes
  ) {
    return {
      ok: false,
      reason: "too_complex",
      message: "Model exceeds preview rendering complexity budgets.",
    };
  }
  return { ok: true };
}

export type ThreeDPathway =
  | {
      kind: "visual_3d";
      renderer: "three_js_sandbox";
      editableVia: "targeted_code_patch";
      persistence: "artifact_revision";
    }
  | {
      kind: "architectural_3d";
      renderer: "unified_webgl_renderer";
      editableVia: "shared_geometry_operation_engine";
      persistence: "scene_graph_and_design_record";
    };

export const STUDIO_3D_PATHWAYS: Record<"visual_3d" | "architectural_3d", ThreeDPathway> = {
  visual_3d: {
    kind: "visual_3d",
    renderer: "three_js_sandbox",
    editableVia: "targeted_code_patch",
    persistence: "artifact_revision",
  },
  architectural_3d: {
    kind: "architectural_3d",
    renderer: "unified_webgl_renderer",
    editableVia: "shared_geometry_operation_engine",
    persistence: "scene_graph_and_design_record",
  },
};
