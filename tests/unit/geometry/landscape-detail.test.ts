import { InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from "three";
import { expect, it } from "vitest";
import { buildFormMesh } from "@/lib/geometry/parametric-form";
import { Form } from "@/lib/geometry/form-schema";
import { applyOperations } from "@/lib/model/operations";
import { roomFromDimensions } from "@/lib/geometry/room";

it("renders deterministic clustered foliage and honours landscape placement transforms", () => {
  const form = Form.parse({
    id: "garden", label: "Gardens", kind: "component", role: "landscape", base: 0.4, center: [1, 2],
    rotation: 30, provenance: "proposed", component: { type: "landscape", shape: "shrub", height: 0.6 },
    instances: [{ id: "near", at: [0, 0, 0] }, { id: "far", at: [4, 2, 1], rotation: 40, scale: 0.8 }],
  });
  const material = new MeshStandardMaterial();
  const detail = buildFormMesh(form, material, 1, undefined, 4);
  const repeat = buildFormMesh(form, material, 1, undefined, 4);
  const preview = buildFormMesh(form, material, 1, undefined, 2);
  const leaves = detail.children[0] as InstancedMesh;
  expect(leaves).toBeInstanceOf(InstancedMesh);
  expect(leaves.userData.instanceIds).toEqual(["near", "far"]);
  expect(leaves.geometry.attributes.position.count).toBeGreaterThan((preview.children[0] as InstancedMesh).geometry.attributes.position.count);
  expect(leaves.geometry.attributes.position.array).toEqual((repeat.children[0] as InstancedMesh).geometry.attributes.position.array);
  detail.updateMatrixWorld(true);
  const matrix = new Matrix4();
  leaves.getMatrixAt(1, matrix);
  expect(new Vector3().setFromMatrixPosition(matrix.premultiply(leaves.matrixWorld)).toArray()).toEqual([5, 1.4, -4]);
});

it("preserves the original shrub when arrayed and gives all placements unique model IDs", () => {
  const form = Form.parse({ id: "shrub", label: "Shrub", kind: "component", role: "landscape", center: [3, 4], rotation: 0,
    base: 0, provenance: "proposed", component: { type: "landscape", shape: "shrub", height: 0.6 } });
  const model = { ...roomFromDimensions({ length: 6, width: 5, height: 3, units: "m" }), forms: [form] };
  const result = applyOperations(model, [{ kind: "array_form", formId: form.id, mode: "linear", count: 3, step: [2, 0] }]);
  expect(result.ok, result.ok ? undefined : JSON.stringify(result.refusals)).toBe(true);
  if (!result.ok) throw new Error("Expected an editable landscape array.");
  const instances = result.model.forms?.[0]?.instances ?? [];
  expect(instances.map(({ at }) => at)).toEqual([[0, 0, 0], [2, 0, 0], [4, 0, 0]]);
  expect(new Set([form.id, ...instances.map(({ id }) => id)]).size).toBe(4);
});
