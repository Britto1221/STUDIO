import { describe, expect, it } from "vitest";
import { Group, Mesh, MeshStandardMaterial, Plane, Raycaster, Vector3 } from "three";
import { buildFormMesh, sampleSpine } from "@/lib/geometry/parametric-form";
import { loftSections } from "@/lib/geometry/loft-sections";
import { roomFromDimensions } from "@/lib/geometry/room";
import { validateGeometry } from "@/lib/geometry/validate";
import { buildReferenceScene, buildSectionFaces } from "@/lib/geometry/reference-scene";
import { convertGeometry } from "@/lib/geometry/units";
import type { Form } from "@/lib/geometry/form-schema";
import { applyOperations, describeModel, normaliseOperation, type WireOperation } from "@/lib/model/operations";
import type { Geometry } from "@/lib/vision/schemas";

const sweep: Form = {
  id: "canopy-1", label: "Entry canopy", role: "canopy", kind: "sweep", base: 2.7, provenance: "inferred",
  spine: { curve: "polyline", points: [[0.5, 1], [2.5, 1]] }, width: 1.2, height: 0.2,
};
const loft: Extract<Form, { kind: "loft" }> = {
  id: "shell-1", label: "Entry shell", role: "shell", kind: "loft", base: 0, provenance: "observed",
  profiles: [
    { elevation: 0, outline: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    { elevation: 2, outline: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]] },
  ],
};
const revolve: Form = {
  id: "rail-1", label: "Turned rail", role: "rail", kind: "revolve", base: 0, provenance: "observed",
  center: [0, 0], profile: [[0.1, 0], [0.1, 1], [0.2, 1], [0.2, 0]], angle: 270,
};
const room = (): Geometry => roomFromDimensions({ length: 5, width: 4, height: 2.7, units: "m" });

describe("parametric architectural forms", () => {
  it("builds bounded meshes for sweep, loft, and revolve forms", () => {
    for (const form of [sweep, loft, revolve]) {
      const group = buildFormMesh(form, new MeshStandardMaterial());
      expect(group.children.length).toBeGreaterThan(0);
      expect(group.children.every((child) => child.userData.id === form.id)).toBe(true);
    }
  });

  it("fills the cut through a closed form mesh", () => {
    const object = new Group();
    object.add(buildFormMesh(sweep, new MeshStandardMaterial()));
    const cut = buildSectionFaces(object, new Plane(new Vector3(1, 0, 0), -1.5), 1e-5);
    expect(cut.getAttribute("position").count).toBeGreaterThan(0);
  });

  it("shows the near loft face and upper sweep surface to an outward-facing material", () => {
    const material = new MeshStandardMaterial();
    const shell = buildFormMesh(loft, material);
    const canopy = buildFormMesh(sweep, material);
    shell.updateMatrixWorld();
    canopy.updateMatrixWorld();
    const front = new Raycaster(new Vector3(0.5, 1, 2), new Vector3(0, 0, -1)).intersectObject(shell, true)[0];
    expect(front.point.z).toBeCloseTo(-0.1);
    expect(front.normal?.z).toBeGreaterThan(0.9);
    const top = new Raycaster(new Vector3(1.5, 5, -1), new Vector3(0, -1, 0)).intersectObject(canopy, true)[0];
    expect(top.point.y).toBeCloseTo(2.9);
    expect(top.normal?.y).toBeGreaterThan(0.99);
  });

  it("adds tessellation to twisted sides while preserving exact authored profile vertices", () => {
    const twisted: Form = {
      ...loft,
      profiles: [loft.profiles[0], { elevation: 2, outline: [[0.4, -0.3], [1.3, 0.4], [0.6, 1.3], [-0.3, 0.6]] }],
    };
    const material = new MeshStandardMaterial();
    const [ordinary] = buildFormMesh(loft, material).children as Mesh[];
    const [refined] = buildFormMesh(twisted, material).children as Mesh[];
    const positions = refined.geometry.getAttribute("position");
    expect(positions.count).toBeGreaterThan(ordinary.geometry.getAttribute("position").count);
    const points = Array.from({ length: positions.count }, (_, i) => new Vector3().fromBufferAttribute(positions, i));
    for (const [x, y] of twisted.profiles[1].outline) {
      expect(points.some((point) => point.distanceTo(new Vector3(x, 2, -y)) < 1e-6)).toBe(true);
    }
    const uv = refined.geometry.getAttribute("uv");
    expect(uv.count).toBe(positions.count);
    expect(Array.from(uv.array).every(Number.isFinite)).toBe(true);
  });

  it("shares surface normals at smooth loft sections and keeps explicit folds sharp", () => {
    const middle = { elevation: 1, outline: loft.profiles[0].outline.map(([x, y]): [number, number] => [2 * x - 0.5, 2 * y - 0.5]) };
    const profiles = [loft.profiles[0], middle, loft.profiles[1]];
    const { rows } = loftSections(profiles);
    expect(rows.length).toBeGreaterThan(profiles.length);
    expect(rows).toContain(middle);
    expect(rows.every(({ outline }) => outline.flat().every((coordinate) => coordinate >= -0.5 && coordinate <= 1.5))).toBe(true);

    function frontNormals(crease: boolean) {
      const [mesh] = buildFormMesh({ ...loft, smooth: true, profiles: [profiles[0], { ...middle, crease }, profiles[2]] },
        new MeshStandardMaterial()).children as Mesh[];
      const positions = mesh.geometry.getAttribute("position");
      const normals = mesh.geometry.getAttribute("normal");
      const at = new Vector3(-0.5, 1, 0.5);
      return Array.from({ length: positions.count }, (_, i) => i)
        .filter((i) => at.distanceTo(new Vector3().fromBufferAttribute(positions, i)) < 1e-6 && normals.getZ(i) > 0.6)
        .map((i) => new Vector3().fromBufferAttribute(normals, i));
    }
    expect(frontNormals(false)).toHaveLength(1);
    const folded = frontNormals(true);
    expect(folded).toHaveLength(2);
    expect(folded[0].dot(folded[1])).toBeLessThan(0.8);
  });

  it("allocates sweep samples to curvature and keeps polyline vertices exact", () => {
    const straight = sampleSpine({ curve: "bezier", points: [[0, 0], [4, 0], [8, 0], [12, 0]] });
    const curved = sampleSpine({ curve: "bezier", points: [[0, 0], [4, -8], [8, 8], [12, 0]] });
    expect(curved.length).toBeGreaterThan(straight.length);
    expect(curved[0]).toEqual([0, 0]);
    expect(curved.at(-1)).toEqual([12, 0]);
    const corners: [number, number][] = [[0, 0], [2, 1], [4, 0]];
    expect(sampleSpine({ curve: "polyline", points: corners })).toEqual(corners);
  });

  it("keeps a partial revolution's ribs within the shell's sweep sector", () => {
    const sector: Form = { ...revolve, angle: 90, role: "shell", center: [0, 0], profile: [[2, 0], [2, 4], [1, 5]] };
    const model = buildFormMesh(sector, new MeshStandardMaterial(), 1, undefined, 4);
    expect(model.children).toHaveLength(2);
    const ribs = model.children[1] as Mesh;
    ribs.geometry.computeBoundingBox();
    const { min, max } = ribs.geometry.boundingBox!;
    expect(min.x).toBeGreaterThan(-0.12);
    expect(min.z).toBeGreaterThan(-0.12);
    expect(max.x).toBeGreaterThan(2);
    expect(max.z).toBeGreaterThan(2);
  });

  it("validates corresponding loft profiles and rejects duplicate ids", () => {
    const model = { ...room(), forms: [loft] };
    expect(validateGeometry(model).ok).toBe(true);
    const mismatched = structuredClone(loft);
    if (mismatched.kind === "loft") mismatched.profiles[1]!.outline.pop();
    expect(validateGeometry({ ...room(), forms: [mismatched] }).ok).toBe(false);
    const reversed = structuredClone(loft);
    if (reversed.kind === "loft") reversed.profiles.reverse();
    expect(validateGeometry({ ...room(), forms: [reversed] }).ok).toBe(false);
    expect(validateGeometry({ ...room(), forms: [sweep, { ...revolve, id: sweep.id }] }).errors.some((issue) => issue.message.includes("Duplicate element id"))).toBe(true);
  });

  it("converts every form length and renders forms in the shared scene", () => {
    const model = { ...room(), forms: [sweep, loft, revolve] };
    const millimetres = convertGeometry(model, "mm");
    expect(millimetres.forms?.[0]).toMatchObject({ base: 2700, width: 1200, height: 200, spine: { points: [[500, 1000], [2500, 1000]] } });
    expect(millimetres.forms?.[1]).toMatchObject({ profiles: [{ elevation: 0, outline: [[0, 0], [1000, 0], [1000, 1000], [0, 1000]] }, { elevation: 2000 }] });
    expect(millimetres.forms?.[2]).toMatchObject({ profile: [[100, 0], [100, 1000], [200, 1000], [200, 0]] });

    const scene = buildReferenceScene(model, { textures: false });
    const found: string[] = [];
    scene.object.traverse((node) => { if (node.userData.kind === "form") found.push(node.userData.id); });
    expect(found).toEqual(["canopy-1", "shell-1", "rail-1"]);
    const description = describeModel(model);
    expect(description).toContain("canopy sweep canopy-1: \"Entry canopy\", polyline points (0.5,1) (2.5,1)");
    expect(description).toContain("profiles 0 at 0:");
    expect(description).toContain("profile (0.1,0) (0.1,1)");
  });

  it("normalises, adds, edits, and protects forms through canonical operations", () => {
    const wire: WireOperation = {
      kind: "add_form", id: "wire-canopy", name: "Wire canopy", formKind: "sweep", role: "canopy", base: 2.7,
      levelId: null, spineCurve: "polyline", points: [[0, 0], [2, 0]], width: 1, height: 0.2,
      endWidth: null, endHeight: null, repeat: null,
    };
    const normalised = normaliseOperation(wire);
    expect(normalised.ok).toBe(true);
    if (!normalised.ok) return;
    const added = applyOperations(room(), [normalised.operation]);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(added.model.forms?.[0]).toMatchObject({ id: "wire-canopy", provenance: "confirmed" });
    const edited = applyOperations(added.model, [{ kind: "set_form_parameter", formId: "wire-canopy", parameter: "width", value: 1.5, acknowledge: true }]);
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.model.forms?.[0]).toMatchObject({ width: 1.5, provenance: "confirmed" });
    expect(applyOperations(edited.model, [{ kind: "remove_form", formId: "wire-canopy" }]).ok).toBe(false);
    expect(applyOperations(edited.model, [{ kind: "remove_form", formId: "wire-canopy", acknowledge: true }]).ok).toBe(true);
  });

  it("copies forms with storeys and shifts forms above a resized storey", () => {
    const model = room();
    model.levels = [{ id: "ground", name: "Ground", base: 0, height: 2.7 }];
    model.forms = [{ ...sweep, base: 0, levelId: "ground" }];
    const copied = applyOperations(model, [{ kind: "add_level", name: "First", copyFromLevelId: "ground" }]);
    expect(copied.ok).toBe(true);
    if (!copied.ok) return;
    const first = copied.model.levels!.find((level) => level.name === "First")!;
    const upperForm = copied.model.forms!.find((form) => form.levelId === first.id)!;
    expect(upperForm).toMatchObject({ id: `${first.id}.${sweep.id}`, provenance: "assumed", base: first.base });
    const resized = applyOperations(copied.model, [{ kind: "set_level_height", levelId: "ground", height: 3.2 }]);
    expect(resized.ok).toBe(true);
    if (!resized.ok) return;
    expect(resized.model.forms!.find((form) => form.id === upperForm.id)!.base).toBeCloseTo(first.base + 0.5);
  });
});
