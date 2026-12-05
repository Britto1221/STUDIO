import { MeshPhysicalMaterial, type HemisphereLight, type Material, type Object3D } from "three";

/** Prune a cloned scene before Three.js traverses it. Removing children during traverse skips siblings. */
export function pruneStillScene(parent: Object3D) {
  for (const child of [...parent.children]) {
    if (!child.visible || (child as HemisphereLight).isHemisphereLight) child.removeFromParent();
    else pruneStillScene(child);
  }
}

/** The viewport uses alpha for inexpensive glass. The still tracer can trace dielectric transmission. */
export function cloneStillPbr(material: Material) {
  const clone = material.clone();
  if (clone instanceof MeshPhysicalMaterial && material.userData.surface === "glass") {
    clone.opacity = 1;
    clone.transparent = false;
    clone.depthWrite = true;
    clone.transmission = 0.95;
    clone.thickness = 0.02;
    clone.attenuationColor.copy(clone.color);
    clone.attenuationDistance = 2;
    clone.color.set("#ffffff");
  }
  return clone;
}
