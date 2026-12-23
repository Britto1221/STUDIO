import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { assessDesign } from "@/lib/architecture/assess";
import { facadeFor, FacadeSpec, FUNCTIONAL_FACADE } from "@/lib/geometry/facade-schema";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { applyOperations, normaliseOperation } from "@/lib/model/operations";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";

const plan = (design: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ConstructionPlan.parse({
  title: "Façade", references: [{ source: 0, role: "geometry", side: "front", note: "Front elevation" }],
  levels: [{ name: "Ground", height: 7, slabThickness: 0.3, perimeter: [
    { at: [-12, -6], thickness: 0.5, openings: [
      ...[0, 1, 2, 3, 4, 5].map((i) => ({ kind: "window", offset: 1.5 + i * 3.6 + (i > 2 ? 2 : 0), width: 1.4, height: 2.4, sill: 1, visibleIn: [0] })),
      { kind: "door", offset: 11, width: 1.8, height: 3, sill: 0, visibleIn: [0] },
    ] },
    { at: [12, -6], thickness: 0.5 }, { at: [12, 6], thickness: 0.5 }, { at: [-12, 6], thickness: 0.5 },
  ] }],
  roof: { kind: "flat", pitchDeg: 0 }, materials: { floor: "#cccccc", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
  design: { intent: "Test", confirmed: [], missing: [], styles: ["gothic"], principles: [], roofStrategy: "Flat", materialStrategy: "Stone",
    sides: { left: "plain", right: "plain", rear: "plain" }, ...design },
  assumptions: [], ...extra,
});
const model = (design: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => {
  const result = compileConstruction(plan(design, extra), 1);
  if (!result.geometry) throw new Error(result.issues.join("; "));
  return result.geometry;
};
const meshes = (object: THREE.Object3D) => {
  const list: THREE.Mesh[] = [];
  object.traverse((child) => { if (child instanceof THREE.Mesh) list.push(child); });
  return list;
};
const triangles = (object: THREE.Object3D) => meshes(object).reduce((sum, mesh) => {
  const geometry = mesh.geometry as THREE.BufferGeometry;
  return sum + (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
}, 0);

describe("façade grammar", () => {
  it("renders editable pane divisions in the styled and plain wall paths", () => {
    const original = model({ styles: ["contemporary"] });
    const opening = original.openings.find(({ kind }) => kind === "window")!;
    const edit = applyOperations(original, [{ kind: "set_opening", openingId: opening.id, paneGrid: { columns: 4, rows: 2 } }]);
    expect(edit.ok).toBe(true);
    if (!edit.ok) throw new Error("Expected the pane edit to succeed.");
    expect(edit.model.openings.find(({ id }) => id === opening.id)?.paneGrid).toEqual({ columns: 4, rows: 2 });
    for (const plain of [false, true]) {
      const before = plain ? { ...original, facade: undefined, design: undefined } : original;
      const after = { ...before, openings: edit.model.openings };
      expect(triangles(buildReferenceScene(after, { detail: 3 }).object))
        .toBeGreaterThan(triangles(buildReferenceScene(before, { detail: 3 }).object));
    }
    const clear = normaliseOperation({ kind: "set_opening", openingId: opening.id, paneGrid: null });
    expect(clear).toMatchObject({ ok: true, operation: { paneGrid: null } });
  });
  it("keeps tropical window louvres off a glazed door and respects an open window", () => {
    const geometry = model({ styles: ["tropical"] });
    const opening = geometry.openings.find(({ kind }) => kind === "window")!;
    const door = geometry.openings.find(({ kind }) => kind === "door")!;
    const openings = geometry.openings.map((cut) => cut.id === opening.id ? { ...cut, assembly: "open" as const }
      : cut.id === door.id ? { ...cut, assembly: "glazed" as const } : cut);
    const forDoor = (glazing: "louvred" | "plain") => meshes(buildReferenceScene({ ...geometry, openings, facade: { ...geometry.facade, glazing } }, { detail: 3 }).object)
      .filter(({ userData }) => userData.id === door.id);
    expect(forDoor("louvred").some(({ userData }) => userData.kind === "glass")).toBe(true);
    const size = (list: THREE.Mesh[]) => list.reduce((total, mesh) => total + mesh.geometry.getAttribute("position").count, 0);
    expect(size(forDoor("louvred"))).toBeLessThanOrEqual(size(forDoor("plain")));
    const scene = buildReferenceScene({ ...geometry, openings }, { detail: 3 }).object;
    expect(meshes(scene).some(({ userData }) => userData.id === opening.id && userData.kind === "glass")).toBe(false);
  });
  it("reduces shadow-pass mesh submissions on the same detailed building", () => {
    const scene = buildReferenceScene(model({ styles: ["neoclassical"] }), { detail: 4, textures: false }).object;
    const visible = meshes(scene);
    const before = visible.filter((mesh) => mesh.castShadow || mesh.userData.lod === 4).length;
    const after = visible.filter((mesh) => mesh.castShadow).length;
    const fine = visible.filter((mesh) => mesh.userData.lod === 4).length;
    expect({ visible: visible.length, before, after, fine }).toEqual({ visible: 45, before: 39, after: 28, fine: 11 });
    expect(fine).toBeGreaterThan(0);
    expect(before - after).toBe(fine);
    expect(after).toBeGreaterThan(0);
  });
  it("takes defaults from the design language and lets explicit choices override them", () => {
    expect(facadeFor(["gothic"])).toMatchObject({ head: "lancet", glazing: "tracery", cornice: "parapet" });
    expect(facadeFor(["mughal"])).toMatchObject({ head: "pointed", surround: "alfiz", glazing: "lattice", cornice: "chhajja" });
    expect(facadeFor(["gothic"], { head: "flat" }).head).toBe("flat");
    expect(facadeFor([]).surround).toBe("none");
    expect(FacadeSpec.safeParse({ reveal: 3 }).success).toBe(false);
  });

  it("develops source-free unstyled buildings with editable functional façade details", () => {
    const raw = ConstructionPlan.parse({
      title: "Unstyled detached house", references: [],
      strategy: { typology: "Detached house", composition: "bilateral", primary: "House",
        assemblies: [{ name: "House", role: "primary-mass", method: "perimeter-walls" }] },
      levels: [{ name: "Ground", height: 3, slabThickness: 0.2, perimeter: [
        { at: [-5, -4], thickness: 0.25, openings: [
          { kind: "door", offset: 1.2, width: 1.1, height: 2.2, sill: 0 },
          { kind: "window", offset: 3, width: 1.4, height: 1.4, sill: 0.9 },
        ] },
        { at: [5, -4], thickness: 0.25 }, { at: [5, 4], thickness: 0.25 }, { at: [-5, 4], thickness: 0.25 },
      ] }],
      roof: { kind: "flat", pitchDeg: 0 },
      materials: { floor: "#cccccc", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" }, assumptions: [],
    });
    const fresh = compileConstruction(raw, 0);
    expect(fresh.geometry, fresh.issues.join("\n")).not.toBeNull();
    expect(fresh.geometry!.facade).toMatchObject({ ...FUNCTIONAL_FACADE, provenance: "proposed" });
    const articulated = buildReferenceScene(fresh.geometry!, { detail: 3, textures: false }).object;
    expect(meshes(articulated).some((mesh) => mesh.userData.kind === "facade")).toBe(true);

    const referenced = compileConstruction(plan({ styles: [] }, { strategy: {
      typology: "Civic building", composition: "bilateral", primary: "Main block",
      assemblies: [{ name: "Main block", role: "primary-mass", method: "perimeter-walls" }],
    } }), 1);
    expect(referenced.geometry, referenced.issues.join("\n")).not.toBeNull();
    expect(referenced.geometry!.facade).toBeUndefined();
    expect(referenced.geometry!.walls[0].facade).toBeUndefined();
    expect(referenced.geometry!.walls.slice(1).map(({ facade }) => facade?.provenance)).toEqual(["proposed", "proposed", "proposed"]);
    const developedSides = buildReferenceScene(referenced.geometry!, { detail: 3, textures: false }).object;
    expect(meshes(developedSides).some((mesh) => mesh.userData.kind === "facade" && mesh.userData.id === "level-1-wall-2")).toBe(true);
  });

  it("records the façade on a styled model and builds articulated walls at detail 3 and 4", () => {
    const geometry = model({ styles: ["neoclassical"] });
    expect(geometry.facade?.provenance).toBe("proposed");
    const detailed = buildReferenceScene(geometry, { detail: 4 }).object;
    const lods = new Set(meshes(detailed).map((mesh) => mesh.userData.lod));
    expect(lods.has(4)).toBe(true);
    expect(meshes(detailed).some((mesh) => mesh.userData.kind === "glass")).toBe(true);
    // Every façade piece keeps an id so it stays selectable.
    expect(meshes(detailed).filter((mesh) => mesh.userData.lod).every((mesh) => typeof mesh.userData.id === "string")).toBe(true);
    const fine = meshes(detailed).filter((mesh) => mesh.userData.lod === 4);
    expect(fine.length).toBeGreaterThan(0);
    expect(fine.every((mesh) => !mesh.castShadow)).toBe(true);
    expect(meshes(detailed).some((mesh) => mesh.userData.lod === 3 && mesh.castShadow)).toBe(true);
    const counts = ([1, 2, 3, 4] as const).map((detail) => triangles(buildReferenceScene(geometry, { detail }).object));
    expect(counts[2]).toBeGreaterThan(counts[1]);
    expect(counts[3]).toBeGreaterThan(counts[2]);
    expect(meshes(buildReferenceScene(geometry, { detail: 3 }).object).some((mesh) => mesh.userData.lod === 4)).toBe(false);
  });

  it("cuts real holes in lattice windows instead of laying glass over them", () => {
    const lattice = buildReferenceScene(model({ styles: ["mughal"] }), { detail: 4 }).object;
    const opening = meshes(lattice).filter((mesh) => mesh.userData.id === "level-1-wall-1-opening-1");
    expect(opening.length).toBeGreaterThan(0);
    expect(opening.some((mesh) => mesh.userData.kind === "glass")).toBe(false);
  });

  it("changes the façade by a validated operation and refuses to change a confirmed one without agreement", () => {
    const geometry = model();
    const wire = normaliseOperation({ kind: "set_facade", facadeField: "head", option: "pointed" });
    expect(wire.ok).toBe(true);
    const changed = applyOperations(geometry, [{ kind: "set_facade", facadeField: "head", option: "pointed" }]);
    expect(changed.ok && changed.model.facade).toMatchObject({ head: "pointed", provenance: "confirmed" });
    if (!changed.ok) return;
    expect(changed.model.walls).toEqual(geometry.walls);
    const refused = applyOperations(changed.model, [{ kind: "set_facade", facadeField: "head", option: "flat" }]);
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.refusals[0].needsConfirmation).toBe(true);
    const acknowledged = applyOperations(changed.model, [{ kind: "set_facade", facadeField: "head", option: "flat", acknowledge: true }]);
    expect(acknowledged.ok && acknowledged.model.facade?.head).toBe("flat");
    expect(applyOperations(geometry, [{ kind: "set_facade", facadeField: "reveal", value: 9 }]).ok).toBe(false);
    expect(applyOperations(geometry, [{ kind: "set_facade", facadeField: "head", option: "wavy" }]).ok).toBe(false);
  });
});

describe("façade critic", () => {
  const facadeFindings = (geometry: ReturnType<typeof model>) => assessDesign(geometry).findings.filter(({ kind }) => kind === "facade");

  it("finds flat unarticulated walls and offers a bounded fix that clears the finding", () => {
    const geometry = model({ styles: [] });
    const [finding] = facadeFindings(geometry);
    expect(finding.message).toMatch(/flat planes/);
    expect(finding.fix?.length).toBeLessThanOrEqual(3);
    const fixed = applyOperations(geometry, finding.fix!);
    expect(fixed.ok).toBe(true);
    if (!fixed.ok) return;
    expect(facadeFindings(fixed.model).map(({ message }) => message)).not.toContainEqual(expect.stringMatching(/flat planes|one plane|two planes/));
    expect(fixed.model.walls).toEqual(geometry.walls);
    expect(fixed.model.openings).toEqual(geometry.openings);
  });

  it("asks for a base, a top, an entrance and bays, and offers no fix on a confirmed façade", () => {
    const geometry = model({ styles: ["contemporary"], facade: { plinth: 0, cornice: "none", doorSurround: "none", surround: "none", fins: 0, pilasters: "none" } });
    const messages = facadeFindings(geometry).map(({ message }) => message);
    expect(messages).toContainEqual(expect.stringMatching(/base course/));
    expect(messages).toContainEqual(expect.stringMatching(/cornice, parapet or coping/));
    expect(messages).toContainEqual(expect.stringMatching(/entrance/));
    expect(messages).toContainEqual(expect.stringMatching(/identical windows/));
    const confirmed = { ...geometry, facade: { ...geometry.facade!, provenance: "confirmed" as const } };
    expect(facadeFindings(confirmed).every(({ fix }) => fix === undefined)).toBe(true);
  });

  it("notes an arch head foreign to the design language without correcting it", () => {
    const [note] = facadeFindings(model({ facade: { head: "flat" } })).filter(({ level }) => level === "note");
    expect(note.message).toMatch(/flat heads, but gothic commonly uses lancet/);
    expect(note.fix).toBeUndefined();
  });
});
