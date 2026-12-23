import type { Geometry } from "@/lib/vision/schemas";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { PHOTO_SURFACES, type SurfaceKind } from "@/lib/geometry/pbr";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { DataTexture, InstancedMesh, Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D, type Texture } from "three";

/** Export an already-built scene without disposing resources owned by its interactive viewer. */
export async function exportSceneGlb(object: Object3D): Promise<Blob> {
  const file = await new GLTFExporter().parseAsync(object, { binary: true });
  if (!(file instanceof ArrayBuffer)) throw new Error("Studio could not export a binary model.");
  return new Blob([file], { type: "model/gltf-binary" });
}

/** Export the same world-scale meshes as the interactive view, including walls with cutouts and pierced slabs. */
export async function exportModelGlb(model: Geometry, { materialLibrary }: { materialLibrary?: string } = {}) {
  const { object, materials, textures, ready, releaseAssets } = buildReferenceScene(model, {
    textures: Boolean(materialLibrary), library: materialLibrary, assets: typeof window !== "undefined", exportTransmission: true,
  });
  object.name = "Studio building";
  try {
    await ready();
    if (materialLibrary) {
      const normalized = new Map<Texture, boolean>();
      for (const material of materials) {
        if (!(material instanceof MeshStandardMaterial)) continue;
        const set = PHOTO_SURFACES[material.userData.surface as SurfaceKind];
        const map = material.map;
        if (set && map) {
          // Standard glTF baseColorFactor has range 0..1. Bake the viewer's albedo normalization into the image.
          if (!normalized.has(map)) {
            const source = map.image as HTMLImageElement | undefined;
            const canvas = document.createElement("canvas");
            const context = canvas.getContext("2d");
            const available = Boolean(source?.naturalWidth && context);
            if (available && context && source) {
              canvas.width = source.naturalWidth;
              canvas.height = source.naturalHeight;
              context.filter = `brightness(${1 / set.albedo})`;
              context.drawImage(source, 0, 0);
              map.image = canvas;
            }
            normalized.set(map, available);
          }
          material.color.multiplyScalar(set.albedo ** 2.2);
          if (!normalized.get(map)) material.map = null;
        }
        if (!material.roughnessMap?.image) material.roughnessMap = null;
        // The exporter resamples normal-map strength with drawImage, which cannot read a procedural DataTexture.
        if (!material.normalMap?.image || material.normalMap instanceof DataTexture) material.normalMap = null;
      }
      object.userData.materials = "Photographic finishes use the bundled CC0 Poly Haven library.";
    }
    return await exportSceneGlb(object);
  } finally {
    releaseAssets();
    const geometries = new Set<BufferGeometry>();
    object.traverse((node) => {
      if (node instanceof Mesh) geometries.add(node.geometry);
      if (node instanceof InstancedMesh) node.dispose();
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const texture of textures) texture.dispose();
  }
}
