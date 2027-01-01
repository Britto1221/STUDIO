import * as THREE from "three";
import type {
  SemanticArchitecturalComponent,
  SemanticComponentKind,
} from "./asset-types";

const PART_KIND_MAP: Record<string, SemanticComponentKind> = {
  plinth: "plinth",
  adhishthana: "plinth",
  chamber: "garbhagriha",
  garbhagriha: "garbhagriha",
  drum: "drum",
  dome: "dome",
  sikhara: "shikhara",
  shikhara: "shikhara",
  vimana: "vimana",
  gopuram: "gopuram",
  mandapa: "mandapa",
  chhatri: "chhatri",
  minaret: "minaret",
  pishtaq: "pishtaq",
  jali: "jali",
  jharokha: "jharokha",
  finial: "finial",
  lotus: "dome",
  charbagh: "charbagh",
  pool: "landscape",
  nandi: "nandi",
  prakara: "wall",
  wall: "wall",
  roof: "roof",
  column: "column",
  pillar: "carved-pillar",
  balcony: "balcony",
  parapet: "railing",
  gate: "facade",
  mosque: "facade",
  jawab: "facade",
};

const LANDSCAPE_KEYS = new Set(["charbagh", "pool", "garden", "lawn", "trees", "landscape"]);

export function mapPartKeyToKind(partKey: string): SemanticComponentKind {
  const lower = partKey.toLowerCase();
  if (PART_KIND_MAP[lower]) return PART_KIND_MAP[lower];
  for (const [k, v] of Object.entries(PART_KIND_MAP)) {
    if (lower.includes(k)) return v;
  }
  return "unknown";
}

export function extractSemanticComponents(root: THREE.Object3D): SemanticArchitecturalComponent[] {
  root.updateMatrixWorld(true);
  const grouped = new Map<string, THREE.Object3D[]>();

  root.traverse((obj) => {
    const part = typeof obj.userData?.part === "string" ? obj.userData.part : null;
    if (!part) return;
    const list = grouped.get(part) ?? [];
    list.push(obj);
    grouped.set(part, list);
  });

  const components: SemanticArchitecturalComponent[] = [];
  for (const [partKey, nodes] of grouped.entries()) {
    const box = new THREE.Box3();
    let materialName = "standard";
    for (const node of nodes) {
      box.expandByObject(node);
      node.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material) {
          const mat = Array.isArray(child.material) ? child.material[0] : child.material;
          if (mat && typeof mat.name === "string" && mat.name.trim()) {
            materialName = mat.name;
          } else if (mat && "color" in mat && mat.color instanceof THREE.Color) {
            materialName = `#${mat.color.getHexString()}`;
          }
        }
      });
    }

    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    if (!box.isEmpty()) {
      box.getSize(size);
      box.getCenter(center);
    }

    const kind = mapPartKeyToKind(partKey);
    const isLandscape = LANDSCAPE_KEYS.has(partKey.toLowerCase()) || kind === "charbagh" || kind === "landscape";
    const editableProps: SemanticArchitecturalComponent["editableProperties"] = isLandscape
      ? ["visible", "material"]
      : ["height", "scale", "diameter", "material", "visible", "position"];

    components.push({
      id: `comp-${partKey}`,
      key: partKey,
      name: partKey.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      kind,
      childrenIds: [],
      position: [Number(center.x.toFixed(3)), Number(center.y.toFixed(3)), Number(center.z.toFixed(3))],
      rotation: [0, 0, 0],
      dimensions: [Number(size.x.toFixed(3)), Number(size.y.toFixed(3)), Number(size.z.toFixed(3))],
      material: materialName,
      geometryRef: partKey,
      visible: nodes.some((n) => n.visible),
      editable: true,
      editableProperties: editableProps,
      validationRules: ["non-negative-dimensions", "finite-bounds"],
    });
  }

  return components;
}

export type HeritageEditMutation =
  | { op: "scale_height"; targetPart: string; factor: number }
  | { op: "scale_diameter"; targetPart: string; factor: number }
  | { op: "change_material"; targetPart: string; colorHex: string; materialLabel: string }
  | { op: "set_visibility"; targetPart: string; visible: boolean }
  | { op: "show_only_main" };

export function applyHeritageComponentMutation(
  root: THREE.Object3D,
  mutation: HeritageEditMutation,
): { applied: boolean; affectedNodes: number; summary: string } {
  let affectedNodes = 0;

  if (mutation.op === "show_only_main") {
    root.traverse((obj) => {
      const part = typeof obj.userData?.part === "string" ? obj.userData.part.toLowerCase() : "";
      if (LANDSCAPE_KEYS.has(part)) {
        obj.visible = false;
        affectedNodes++;
      }
    });
    return {
      applied: affectedNodes > 0,
      affectedNodes,
      summary: "Hid landscape/site elements to isolate the main monument structure.",
    };
  }

  const targetLower = mutation.targetPart.toLowerCase();
  root.traverse((obj) => {
    const part = typeof obj.userData?.part === "string" ? obj.userData.part.toLowerCase() : "";
    if (!part || (part !== targetLower && !part.includes(targetLower))) return;

    if (mutation.op === "scale_height") {
      obj.scale.y *= mutation.factor;
      affectedNodes++;
    } else if (mutation.op === "scale_diameter") {
      obj.scale.x *= mutation.factor;
      obj.scale.z *= mutation.factor;
      affectedNodes++;
    } else if (mutation.op === "set_visibility") {
      obj.visible = mutation.visible;
      affectedNodes++;
    } else if (mutation.op === "change_material") {
      const nextColor = new THREE.Color(mutation.colorHex);
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh && child.material) {
          const cloned = Array.isArray(child.material)
            ? child.material.map((m) => m.clone())
            : child.material.clone();
          const list = Array.isArray(cloned) ? cloned : [cloned];
          for (const m of list) {
            if ("color" in m && m.color instanceof THREE.Color) {
              m.color.copy(nextColor);
            }
            m.name = mutation.materialLabel;
          }
          child.material = Array.isArray(cloned) ? cloned : cloned;
          affectedNodes++;
        }
      });
    }
  });

  return {
    applied: affectedNodes > 0,
    affectedNodes,
    summary:
      affectedNodes > 0
        ? `Applied ${mutation.op} on "${mutation.targetPart}" (${affectedNodes} node(s)).`
        : `No matching component found for "${mutation.targetPart}".`,
  };
}
