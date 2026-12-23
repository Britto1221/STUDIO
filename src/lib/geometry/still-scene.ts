import { MeshPhysicalMaterial, type HemisphereLight, type Material, type Object3D } from "three";
import { surfaceFactory } from "./pbr";

/** Prune a cloned scene before Three.js traverses it. Removing children during traverse skips siblings. */
export function pruneStillScene(parent: Object3D) {
  for (const child of [...parent.children]) {
    if (!child.visible || (child as HemisphereLight).isHemisphereLight) child.removeFromParent();
    else pruneStillScene(child);
  }
}

/** The viewport uses alpha for inexpensive glass. The still tracer can trace dielectric transmission. */
export function cloneStillPbr(material: Material) {
  // The draft viewport stores tint in an inexpensive alpha material. Restore the physical
  // finish when tracing a model from that viewport.
  if (material instanceof MeshPhysicalMaterial && material.transmission === 0 &&
      (material.userData.surface === "frosted-glass" || material.userData.surface === "water")) {
    return surfaceFactory({ textures: false, exportTransmission: true })
      .get(material.userData.surface, `#${material.color.getHexString()}`);
  }
  const clone = material.clone();
  if (clone instanceof MeshPhysicalMaterial && material.userData.surface === "glass") {
    clone.opacity = 1;
    clone.transparent = false;
    clone.depthWrite = true;
    clone.transmission = 0.95;
    clone.thickness = 0.02;
    clone.attenuationColor.copy(clone.color);
    // The modelled 20 mm panel needs a short absorption distance to retain the selected tint.
    clone.attenuationDistance = 0.055;
    clone.roughness = Math.max(0.065, clone.roughness);
    clone.color.set("#ffffff");
  }
  return clone;
}
