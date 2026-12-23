import * as THREE from "three";

export type PerformanceBudget = {
  maxDrawCalls: number;
  maxTriangles: number;
  maxTextureSize: number;
  maxUniqueMaterials: number;
};

export const PERFORMANCE_BUDGETS: Record<"desktop" | "mobile", PerformanceBudget> = {
  desktop: {
    maxDrawCalls: 650,
    maxTriangles: 350_000,
    maxTextureSize: 2048,
    maxUniqueMaterials: 64,
  },
  mobile: {
    maxDrawCalls: 260,
    maxTriangles: 140_000,
    maxTextureSize: 1024,
    maxUniqueMaterials: 40,
  },
};

export type ScenePerformanceMetrics = {
  drawCalls: number;
  triangles: number;
  meshCount: number;
  instancedMeshCount: number;
  uniqueGeometries: number;
  uniqueMaterials: number;
  uniqueTextures: number;
  maxTextureSize: number;
  warnings: string[];
};

/**
 * Deterministically profiles a Three.js scene graph for draw calls, triangle density,
 * geometry/material reuse, instancing, and texture dimensions. Pure read-only traversal.
 */
export function measureScenePerformance(
  root: THREE.Object3D,
  options: { target?: "desktop" | "mobile"; budget?: Partial<PerformanceBudget> } = {},
): ScenePerformanceMetrics {
  const base = PERFORMANCE_BUDGETS[options.target ?? "desktop"];
  const budget: PerformanceBudget = { ...base, ...options.budget };

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  let drawCalls = 0;
  let triangles = 0;
  let meshCount = 0;
  let instancedMeshCount = 0;
  let maxTextureSize = 0;

  const inspectTexture = (tex: unknown) => {
    if (!(tex instanceof THREE.Texture)) return;
    textures.add(tex);
    const img = tex.image as { width?: number; height?: number } | undefined;
    if (img && typeof img.width === "number" && typeof img.height === "number") {
      maxTextureSize = Math.max(maxTextureSize, img.width, img.height);
    }
  };

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.visible) return;
    meshCount += 1;
    drawCalls += 1;
    const isInstanced = node instanceof THREE.InstancedMesh;
    if (isInstanced) instancedMeshCount += 1;

    const geom = node.geometry;
    geometries.add(geom);
    const index = geom.getIndex();
    const pos = geom.getAttribute("position");
    const perMeshTris = Math.floor((index ? index.count : pos?.count ?? 0) / 3);
    triangles += isInstanced ? perMeshTris * Math.max(0, node.count) : perMeshTris;

    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of mats) {
      if (!mat) continue;
      materials.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      inspectTexture(std.map);
      inspectTexture(std.normalMap);
      inspectTexture(std.roughnessMap);
      inspectTexture(std.metalnessMap);
      inspectTexture(std.aoMap);
    }
  });

  const warnings: string[] = [];
  if (drawCalls > budget.maxDrawCalls) {
    warnings.push(`Draw calls (${drawCalls}) exceed ${options.target ?? "desktop"} budget (${budget.maxDrawCalls}).`);
  }
  if (triangles > budget.maxTriangles) {
    warnings.push(`Triangle count (${triangles.toLocaleString()}) exceeds ${options.target ?? "desktop"} budget (${budget.maxTriangles.toLocaleString()}).`);
  }
  if (maxTextureSize > budget.maxTextureSize) {
    warnings.push(`Max texture dimension (${maxTextureSize}px) exceeds ${options.target ?? "desktop"} budget (${budget.maxTextureSize}px).`);
  }
  if (materials.size > budget.maxUniqueMaterials) {
    warnings.push(`Unique material count (${materials.size}) exceeds ${options.target ?? "desktop"} budget (${budget.maxUniqueMaterials}).`);
  }

  return {
    drawCalls,
    triangles,
    meshCount,
    instancedMeshCount,
    uniqueGeometries: geometries.size,
    uniqueMaterials: materials.size,
    uniqueTextures: textures.size,
    maxTextureSize,
    warnings,
  };
}
