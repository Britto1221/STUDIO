import * as THREE from "three";

export const MODEL_PRESENTATIONS = {
  realistic: { label: "Realistic materials", background: "#d6dce0", exposure: 0.92 },
  clay: { label: "White clay", background: "#aeb6bb", exposure: 0.86 },
  technical: { label: "Technical drawing", background: "#f7f7f5", exposure: 1 },
  miniature: { label: "Architectural miniature", background: "#c5c4bf", exposure: 0.95 },
} as const;
export type ModelPresentation = keyof typeof MODEL_PRESENTATIONS;

/** A viewer presentation can replace surfaces and add linework without changing the model mesh or its coordinates. */
export function applyPresentation(object: THREE.Object3D, style: ModelPresentation) {
  const lines: THREE.LineSegments[] = [];
  const materials: THREE.Material[] = [];
  if (style === "realistic") return { lines, materials };
  const make = (color: string, opacity = 1) => {
    const properties = { color, opacity, transparent: opacity < 1 };
    const material = style === "technical"
      ? new THREE.MeshBasicMaterial({ ...properties, polygonOffset: true, polygonOffsetFactor: 1 })
      : new THREE.MeshStandardMaterial({ ...properties, roughness: 0.83 });
    materials.push(material);
    return material;
  };
  const wall = make(style === "miniature" ? "#d0b59a" : "#f3f1ec");
  const floor = make(style === "miniature" ? "#8f8374" : "#e6e5df");
  const trim = make(style === "miniature" ? "#6b5140" : "#b0b2b2");
  const glass = make(style === "miniature" ? "#688a91" : "#bdcbd4", 0.48);
  const ink = style === "technical" ? new THREE.LineBasicMaterial({ color: "#29323a" }) : undefined;
  if (ink) materials.push(ink);
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const kind = node.userData.kind;
    node.material = kind === "glass" ? glass
      : kind === "floor" || kind === "slab" ? floor
        : kind === "frame" || kind === "roof" || kind === "furniture" ? trim : wall;
    if (ink && kind !== "glass") {
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(node.geometry, 24), ink);
      node.add(edges);
      lines.push(edges);
    }
  });
  return { lines, materials };
}
