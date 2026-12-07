import * as THREE from "three";
import type { Form } from "./form-schema";
import { STUDIO_ASSETS } from "./studio-asset-catalog";

type Placement = { group: THREE.Group; spec: { width: number; depth: number; height: number; count?: number } };

export function sceneAssets(enabled: boolean) {
  const placements: Placement[] = [];
  let released = false;
  let loading: Promise<void> | undefined;
  return {
    add(form: Form, group: THREE.Group) {
      if (enabled && form.kind === "component" && form.component.type === "furniture" && form.component.shape === "lounge-chair") {
        placements.push({ group, spec: form.component });
      }
    },
    ready(materials: THREE.Material[], textures: THREE.Texture[]) {
      if (!placements.length || released) return Promise.resolve();
      return loading ??= (async () => {
        const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
        const model = await new GLTFLoader().loadAsync(STUDIO_ASSETS["lounge-chair"].url);
        // The catalog GLB contains one mesh with baked transforms and one shared PBR material.
        const mesh = model.scene.children[0];
        if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
        const { geometry, material } = mesh;
        const maps = [material.map, material.normalMap, material.roughnessMap, material.metalnessMap]
          .filter((map): map is THREE.Texture => map !== null);
        geometry.computeBoundingBox();
        const bounds = geometry.boundingBox!;
        const size = bounds.getSize(new THREE.Vector3());
        if (released || ![size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0)) {
          geometry.dispose();
          material.dispose();
          new Set(maps).forEach((map) => map.dispose());
          return;
        }
        const centre = bounds.getCenter(new THREE.Vector3());
        geometry.translate(-centre.x, -bounds.min.y, -centre.z);
        materials.push(material);
        textures.push(...new Set(maps));
        for (const { group, spec } of placements) {
          const prior = group.children[0];
          if (prior instanceof THREE.Mesh && !Array.isArray(prior.material)) {
            material.clippingPlanes = prior.material.clippingPlanes;
            material.clipShadows = prior.material.clipShadows;
          }
          group.traverse((node) => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
          group.clear();
          const count = spec.count ?? 1;
          const scale = new THREE.Vector3(spec.width / size.x, spec.height / size.y, spec.depth / size.z);
          const instance = new THREE.InstancedMesh(geometry, material, count);
          const m = new THREE.Matrix4();
          for (let i = 0; i < count; i++) {
            m.makeScale(scale.x, scale.y, scale.z);
            m.setPosition((i - (count - 1) / 2) * spec.width * 1.15, 0, 0);
            instance.setMatrixAt(i, m);
          }
          instance.castShadow = instance.receiveShadow = true;
          instance.userData = { ...group.userData, kind: "furniture", section: false, asset: "lounge-chair" };
          group.add(instance);
        }
      })().catch(() => { /* Network or decoding failure leaves the procedural assembly in place. */ });
    },
    release() { released = true; },
  };
}
