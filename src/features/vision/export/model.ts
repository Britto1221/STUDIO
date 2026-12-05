import type { Geometry } from "@/lib/vision/schemas";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { Mesh } from "three";

/** Export the same world-scale meshes as the interactive view, including walls with cutouts and pierced slabs. */
export async function exportModelGlb(model: Geometry) {
  const { object, materials, textures } = buildReferenceScene(model, { textures: false });
  object.name = "Studio building";
  try {
    const file = await new GLTFExporter().parseAsync(object, { binary: true });
    if (!(file instanceof ArrayBuffer)) throw new Error("Studio could not export a binary model.");
    return new Blob([file], { type: "model/gltf-binary" });
  } finally {
    object.traverse((node) => { if (node instanceof Mesh) node.geometry.dispose(); });
    for (const material of materials) material.dispose();
    for (const texture of textures) texture.dispose();
  }
}
