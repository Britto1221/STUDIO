import { InstancedMesh, Matrix4, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { exportModelGlb } from "@/features/vision/export/model";
import { retrieveKnowledge } from "@/lib/architecture/knowledge";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { applyOperations } from "@/lib/model/operations";
import { compileConstruction } from "@/lib/vision/construction";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import type { Geometry } from "@/lib/vision/schemas";

type Instruction = NonNullable<ConstructionPlan["components"]>[number];
function build(components: Instruction[]): Geometry {
  const plan = ConstructionPlan.parse({
    title: "Seating geometry stress test", references: [], assumptions: [],
    levels: [{ name: "Ground", height: 3.4, slabThickness: 0.25,
      perimeter: [[-125, -125], [125, -125], [125, 125], [-125, 125]].map((at) => ({ at, thickness: 0.25 })) }],
    roof: { kind: "none", pitchDeg: 0 },
    materials: { floor: "#bbbbbb", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
    components,
  });
  const result = compileConstruction(plan, 0);
  if (!result.geometry) throw new Error(result.issues.join("\n"));
  return result.geometry;
}

const seats: Instruction = {
  type: "seating", label: "Block", at: [0, 0], level: 0, rows: 6, width: 7.3,
  rowSpacing: 0.88, seatSpacing: 0.55, aisleWidth: 0.9, stepHeight: 0.27,
};

describe("procedural seating blocks", () => {
  it("instantiates real seats, leaves edge clearance and changes only the edited block", () => {
    const model = build([seats, { ...seats, label: "Other block", at: [10, 0] }]);
    const scene = buildReferenceScene(model, { textures: false });
    const allInstanced = scene.object.getObjectsByProperty("isInstancedMesh", true) as InstancedMesh[];
    const chairs = allInstanced.filter((m) => m.userData.slot === "accent");
    const frames = allInstanced.filter((m) => m.userData.slot === "metal");
    expect(chairs).toHaveLength(2);
    expect(frames).toHaveLength(2);
    expect(chairs[0].geometry).toBe(chairs[1].geometry);
    expect(frames[0].geometry).toBe(frames[1].geometry);
    expect(chairs[0].count).toBe(60);
    const matrix = new Matrix4();
    chairs[0].getMatrixAt(0, matrix);
    const first = new Vector3().setFromMatrixPosition(matrix);
    chairs[0].getMatrixAt(50, matrix);
    const last = new Vector3().setFromMatrixPosition(matrix);
    expect(first.toArray()).toEqual(expect.arrayContaining([expect.closeTo(-2.475), expect.closeTo(0.22), expect.closeTo(-0.44)]));
    expect(last.y - first.y).toBeCloseTo(5 * 0.27);
    const result = applyOperations(model, [{ kind: "set_component", formId: chairs[0].userData.id, field: "rows", value: 8 }]);
    if (!result.ok) throw new Error(JSON.stringify(result.refusals));
    expect(result.model.forms?.[0]).toMatchObject({ id: model.forms![0].id, component: { rows: 8 } });
    expect(result.model.forms?.[1]).toEqual(model.forms?.[1]);
    expect(retrieveKnowledge("stepped seat rows lead to a vomitory").digest).toContain("component seating");
  });

  it("keeps radial blocks distinct and preserves 39,648 actual seats in a binary export", async () => {
    const radial: Instruction = { ...seats, width: undefined, label: "Lower tier", about: [0, 0], radial: 16,
      sweep: 18, ring: 67, rows: 32, aisleWidth: 1.2 };
    const model = build([radial, { ...radial, label: "Upper tier", ring: 100, rows: 20, offset: 12 }]);
    const scene = buildReferenceScene(model, { textures: false });
    const allInstanced = scene.object.getObjectsByProperty("isInstancedMesh", true) as InstancedMesh[];
    const instances = allInstanced.filter((m) => m.userData.slot === "accent");
    const frames = allInstanced.filter((m) => m.userData.slot === "metal");
    expect(instances).toHaveLength(32);
    expect(frames).toHaveLength(32);
    expect(new Set(instances.map((instance) => instance.userData.id)).size).toBe(32);
    expect(new Set(instances.map((instance) => instance.geometry)).size).toBe(1);
    expect(new Set(frames.map((instance) => instance.geometry)).size).toBe(1);
    expect(instances.reduce((count, instance) => count + instance.count, 0)).toBe(39648);
    expect(frames.reduce((count, instance) => count + instance.count, 0)).toBe(39648);
    const sample = instances[0];
    const matrix = new Matrix4();
    sample.getMatrixAt(0, matrix);
    const towardFocus = new Vector3().setFromMatrixPosition(matrix).setY(0).normalize().negate();
    const forward = new Vector3(0, 0, 1).transformDirection(matrix);
    expect(forward.dot(towardFocus)).toBeCloseTo(1);

    vi.stubGlobal("FileReader", class {
      result: ArrayBuffer | null = null;
      onloadend?: () => void;
      readAsArrayBuffer(blob: Blob) {
        void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); });
      }
    });
    try {
      const bytes = await (await exportModelGlb(model)).arrayBuffer();
      const header = new DataView(bytes);
      expect(header.getUint32(0, true)).toBe(0x46546c67);
      expect(header.getUint32(8, true)).toBe(bytes.byteLength);
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, header.getUint32(12, true))));
      expect(json.extensionsUsed).toContain("EXT_mesh_gpu_instancing");
      const translations = json.nodes.flatMap((node: { extensions?: { EXT_mesh_gpu_instancing?: { attributes: { TRANSLATION: number } } } }) => {
        const data = node.extensions?.EXT_mesh_gpu_instancing;
        return data ? [data.attributes.TRANSLATION] : [];
      });
      expect(translations).toHaveLength(64);
      expect(translations.reduce((total: number, index: number) => total + json.accessors[index].count, 0)).toBe(39648 * 2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
