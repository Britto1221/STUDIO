import type { BufferGeometry, Material, Object3D } from "three";
import { InstancedMesh, Mesh } from "three";
import {
  buildArchitecturalModelFromAiSpec,
  type AiArchitecturalSpec,
} from "@/lib/3d-engine/ai-architect";
import { buildArchitecturalBuildingGroup } from "@/lib/3d-engine/architectural-model";
import { exportSceneGlb } from "@/features/vision/export/model";

function disposeObjectResources(root: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  root.traverse((node) => {
    if (node instanceof Mesh) {
      geometries.add(node.geometry);
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) materials.add(m);
    }
    if (node instanceof InstancedMesh) {
      node.dispose();
    }
  });
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
}

/**
 * Minimal FileReader polyfill for Node.js/Vercel serverless runtimes where Three.js
 * `GLTFExporter` calls `readAsArrayBuffer()` on a `Blob` when emitting binary GLB.
 */
function ensureNodeFileReader(): void {
  if (typeof globalThis.FileReader !== "undefined") return;
  class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    onerror: ((err: unknown) => void) | null = null;
    readAsArrayBuffer(blob: Blob): void {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf;
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }
    readAsDataURL(blob: Blob): void {
      blob
        .arrayBuffer()
        .then((buf) => {
          const base64 = Buffer.from(buf).toString("base64");
          this.result = `data:${blob.type || "application/octet-stream"};base64,${base64}`;
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }
  }
  (globalThis as unknown as { FileReader: unknown }).FileReader = NodeFileReader;
}

/**
 * Exports a Universal Architecture Engine AiArchitecturalSpec as a real binary GLB
 * (`model/gltf-binary`) by reusing Studio's existing `exportSceneGlb()` from
 * `src/features/vision/export/model.ts`. Always disposes GPU/CPU geometry afterward.
 */
export async function exportUniversalArchSpecGlb(
  archSpec: AiArchitecturalSpec,
): Promise<Blob> {
  ensureNodeFileReader();
  const model = buildArchitecturalModelFromAiSpec(archSpec);
  const group = buildArchitecturalBuildingGroup(model, {
    paintHex: archSpec.materials.wallHex,
  });
  group.name = archSpec.title.slice(0, 80) || "Studio Architecture";
  group.userData = {
    source: "studio-universal-architecture",
    typology: archSpec.typology,
    floors: archSpec.footprint.floors,
    units: "meters",
  };
  try {
    return await exportSceneGlb(group);
  } finally {
    disposeObjectResources(group);
  }
}
