import * as THREE from "three";
import type { Form } from "./form-schema";
import { STUDIO_ASSETS } from "./studio-asset-catalog";

type Placement = { group: THREE.Group; spec: { width: number; depth: number; height: number; count?: number } };

function addTrees(scene: THREE.Group, placements: Placement[], materials: THREE.Material[], released: boolean) {
  scene.updateMatrixWorld(true);
  const parts: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; transform: THREE.Matrix4 }[] = [];
  const bounds = new THREE.Box3().setFromObject(scene);
  scene.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial) {
      parts.push({ geometry: part.geometry, material: part.material, transform: part.matrixWorld });
    }
  });
  const size = bounds.getSize(new THREE.Vector3());
  if (released || !parts.length || ![size.x, size.y, size.z].every((n) => Number.isFinite(n) && n > 0)) {
    for (const { geometry, material } of parts) { geometry.dispose(); material.dispose(); }
    return;
  }
  const center = bounds.getCenter(new THREE.Vector3());
  const origin = new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z);
  for (const { material } of parts) {
    material.color.set(material.name === "leafsGreen" ? "#586f44" : "#70533c");
    material.metalness = 0;
    material.roughness = 0.9;
    materials.push(material);
  }
  for (const { group, spec } of placements) {
    group.traverse((node) => { if (node instanceof THREE.Mesh) node.geometry.dispose(); });
    group.clear();
    const count = spec.count ?? 1;
    const stride = Math.max(spec.width, spec.depth) * 1.35;
    const fit = new THREE.Matrix4().makeScale(spec.width / size.x, spec.height / size.y, spec.depth / size.z);
    for (const { geometry, material, transform } of parts) {
      const instance = new THREE.InstancedMesh(geometry, material, count);
      const tree = fit.clone().multiply(origin).multiply(transform);
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < count; i++) {
        matrix.makeTranslation((i - (count - 1) / 2) * stride, 0, 0).multiply(tree);
        instance.setMatrixAt(i, matrix);
      }
      instance.castShadow = instance.receiveShadow = true;
      instance.userData = { ...group.userData, kind: "landscape", section: false, asset: "kenney-tree" };
      group.add(instance);
    }
  }
}

export function sceneAssets(enabled: boolean, detail: 1 | 2 | 3 | 4) {
  const placements: Placement[] = [];
  const trees: Placement[] = [];
  let released = false;
  let loading: Promise<void> | undefined;
  return {
    add(form: Form, group: THREE.Group) {
      if (enabled && detail === STUDIO_ASSETS["lounge-chair"].detail && form.kind === "component" && form.component.type === "furniture" && form.component.shape === "lounge-chair") {
        placements.push({ group, spec: form.component });
      }
      if (enabled && detail === STUDIO_ASSETS["kenney-tree"].detail && form.kind === "component" && form.component.type === "landscape" && form.component.shape === "tree" && !form.instances?.length) {
        const spec = form.component;
        const width = spec.width ?? (spec.radius ? spec.radius * 2 : 2.5);
        trees.push({ group, spec: { ...spec, width, depth: spec.depth ?? width } });
      }
    },
    ready(materials: THREE.Material[], textures: THREE.Texture[]) {
      if ((!placements.length && !trees.length) || released) return Promise.resolve();
      return loading ??= (async () => {
        const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
        if (trees.length) {
          try {
            const { MeshoptDecoder } = await import("three/addons/libs/meshopt_decoder.module.js");
            const tree = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(STUDIO_ASSETS["kenney-tree"].url);
            addTrees(tree.scene, trees, materials, released);
          } catch { /* Keep the procedural trees when a local asset cannot load. */ }
        }
        if (!placements.length || released) return;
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
