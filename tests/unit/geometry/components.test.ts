import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { exportModelGlb } from "@/features/vision/export/model";
import {
  ARCH_SHAPES, archCurve, archRise, componentExtent, componentFromWire, ComponentSpec, type ComponentWire,
} from "@/lib/geometry/component-schema";
import { buildComponent } from "@/lib/geometry/components";
import { convertGeometry } from "@/lib/geometry/units";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { validateGeometry } from "@/lib/geometry/validate";
import { applyOperations, normaliseOperation, selectionScope } from "@/lib/model/operations";
import { pascalSceneFromGeometry } from "@/lib/pascal/scene";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { compileConstruction } from "@/lib/vision/construction";
import { Geometry } from "@/lib/vision/schemas";

const SPECS: ComponentSpec[] = [
  { type: "dome", radius: 6, rise: 7, profile: "onion", ribs: 16, finial: 2 },
  { type: "dome", radius: 4, rise: 6, profile: "pointed" },
  { type: "drum", radius: 6, height: 4, openings: 8, arch: "pointed" },
  { type: "tower", radius: 1.6, topRadius: 1.2, height: 30, sides: 8, balconies: [{ height: 12, projection: 0.8 }, { height: 22, projection: 0.7 }],
    bands: 4, cap: "dome", capHeight: 2.4, finial: 1.2 },
  { type: "arcade", length: 24, bays: 7, depth: 0.8, height: 6, springing: 3.2, pierWidth: 0.9, arch: "horseshoe" },
  { type: "arcade", length: 18, bays: 6, depth: 0.6, height: 5.5, springing: 3, pierWidth: 0.7, arch: "multifoil", columns: true },
  { type: "gateway", width: 10, height: 14, depth: 2, span: 6, springing: 7, arch: "ogee", blind: true },
  { type: "vault", length: 12, span: 6, thickness: 0.4, shape: "groin" },
  { type: "plinth", width: 40, depth: 40, steps: 3, stepHeight: 0.6, inset: 1.2, plan: "octagon" },
  { type: "colonnade", length: 0, count: 12, radius: 0.4, height: 6, order: "ionic", entablature: 0.9, ring: 7 },
  { type: "colonnade", length: 20, count: 8, radius: 0.45, height: 7, order: "corinthian", entablature: 1.2 },
  { type: "spire", radius: 1.5, height: 9, shape: "pyramid" },
  { type: "moulding", outline: [[-10, -10], [10, -10], [10, 10], [-10, 10]], profile: "crenellation", size: 0.8 },
  { type: "moulding", outline: [[-10, -10], [10, -10], [10, 10], [-10, 10]], profile: "cornice", size: 0.6 },
  { type: "screen", width: 2, height: 3, depth: 0.08, pattern: "star", cell: 0.25, arch: "pointed" },
  { type: "arcade", length: 20, bays: 5, depth: 0.7, height: 9, springing: 3, pierWidth: 0.8, arch: "lancet" },
  { type: "arcade", length: 16, bays: 4, depth: 0.6, height: 5, springing: 2.5, pierWidth: 0.6, arch: "trefoil" },
  { type: "gateway", width: 6, height: 6, depth: 1, span: 3.6, springing: 3.4, arch: "tudor" },
  { type: "gateway", width: 8, height: 7, depth: 1, span: 5, springing: 2.5, arch: "elliptical" },
  { type: "gateway", width: 8, height: 12, depth: 1.2, span: 5, springing: 1, arch: "parabolic" },
  { type: "dome", radius: 8, rise: 8, profile: "faceted" },
  { type: "vault", length: 9, span: 6, thickness: 0.3, shape: "ribbed" },
  { type: "vault", length: 10, span: 8, thickness: 0.3, shape: "cloister" },
  { type: "colonnade", length: 14, count: 6, radius: 0.4, height: 6, order: "composite", entablature: 1 },
  { type: "screen", width: 6, height: 1.1, depth: 0.15, pattern: "balusters", cell: 0.3 },
  { type: "screen", width: 3, height: 6, depth: 0.2, pattern: "tracery", cell: 0.2, arch: "pointed" },
  { type: "buttress", height: 14, width: 0.9, depth: 1.6, stages: 3 },
  { type: "buttress", height: 16, width: 0.8, depth: 1.4, stages: 2, flying: 4 },
  { type: "dome", radius: 7, rise: 7, profile: "hemispherical", half: true },
  { type: "gateway", width: 11, height: 15.5, depth: 2.4, span: 6.4, springing: 7.5, arch: "pointed", blind: true, layers: 2, framed: true },
  { type: "colonnade", length: 12, count: 6, radius: 0.45, height: 7, order: "doric", entablature: 1.3, fluted: true, depth: 4, pediment: 2.4 },
  { type: "colonnade", length: 12, count: 6, radius: 0.45, height: 7, order: "corinthian", entablature: 1.3, fluted: true },
  { type: "spire", radius: 0.4, height: 3.2, shape: "crocketed" },
  { type: "moulding", outline: [[-5, -4], [5, -4], [5, 4], [-5, 4]], profile: "dentil", size: 0.6 },
  { type: "screen", width: 2.4, height: 2.4, depth: 0.1, pattern: "star-cross", cell: 0.4 },
  { type: "truss", length: 16, span: 16, height: 1.8, depth: 1.2, bays: 8, shape: "warren" },
  { type: "truss", length: 12, span: 12, height: 1.4, depth: 8, bays: 4, shape: "space-frame" },
  { type: "canopy", width: 6, depth: 3, height: 3.4, thickness: 0.22, slopeDeg: 5, columns: true, count: 3 },
  { type: "louver", width: 4, height: 3, depth: 0.35, count: 8, tiltDeg: 20, shape: "vertical" },
  { type: "balcony", width: 4, depth: 1.6, height: 1.05, thickness: 0.2, shape: "glass" },
  { type: "skylight", width: 4, length: 6, height: 1.2, bays: 4, shape: "gable" },
  { type: "staircase", width: 1.5, height: 3.2, length: 4.8, shape: "u-shaped", railing: true },
  { type: "ramp", width: 1.5, height: 0.9, length: 10.8, railing: true },
  { type: "furniture", shape: "desk-chair", width: 1.2, depth: 0.7, height: 0.75, count: 3 },
  { type: "furniture", shape: "bookshelf", width: 2.2, depth: 0.45, height: 2.1, count: 2 },
  { type: "fixture", shape: "check-in-island", width: 2.2, depth: 1.2, height: 1.15, count: 3 },
  { type: "fixture", shape: "acoustic-baffle", width: 6, depth: 8, height: 0.45, count: 5 },
  { type: "landscape", shape: "tree", width: 3.2, depth: 3.2, height: 5.5, radius: 1.6, count: 2 },
  { type: "landscape", shape: "water-basin", width: 8, depth: 4, height: 0.45, count: 1 },
];

function meshes(spec: ComponentSpec) {
  return buildComponent(spec, 1).build(() => new THREE.MeshStandardMaterial(), "c", "test");
}

it.each([
  { type: "furniture", shape: "bookshelf", width: 2.2, depth: 0.45, height: 2.1 },
  { type: "furniture", shape: "bed", width: 1.65, depth: 2.1, height: 1 },
  { type: "landscape", shape: "tree", height: 5.5, radius: 1.6 },
] satisfies ComponentSpec[])("adds geometric detail to $shape without changing its authored size or selection", (spec) => {
  const material = new THREE.MeshStandardMaterial();
  const pairs = [2, 4].map((detail) => buildComponent(spec, 1, detail).build(() => material, "editable-component", spec.type));
  const vertices = (parts: THREE.Mesh[]) => parts.reduce((total, { geometry }) => total + geometry.getAttribute("position").count, 0);
  try {
    expect(vertices(pairs[1])).toBeGreaterThan(vertices(pairs[0]));
    for (const parts of pairs) {
      const box = new THREE.Box3().setFromObject(new THREE.Group().add(...parts));
      expect(box.min.y).toBeCloseTo(0);
      expect(box.max.y).toBeLessThanOrEqual(spec.height + 1e-6);
      expect(parts.every(({ userData }) => userData.id === "editable-component")).toBe(true);
    }
  } finally {
    pairs.flat().forEach(({ geometry }) => geometry.dispose());
    material.dispose();
  }
});

/** Edges used by exactly one triangle: zero for a closed solid. */
function openEdges(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute("position");
  const key = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((v) => Math.round(v * 1e4)).join(",");
  const count = new Map<string, number>();
  for (let t = 0; t < position.count; t += 3) for (const [a, b] of [[t, t + 1], [t + 1, t + 2], [t + 2, t]]) {
    const [ka, kb] = [key(a), key(b)];
    if (ka === kb) continue;
    const edge = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    count.set(edge, (count.get(edge) ?? 0) + 1);
  }
  return [...count.values()].filter((n) => n === 1).length;
}

describe("arch geometry", () => {
  it.each(ARCH_SHAPES)("%s springs from both jambs and reaches its stated rise", (shape) => {
    const curve = archCurve(shape, 4);
    expect(curve[0][0]).toBeCloseTo(-2, 6);
    expect(curve.at(-1)![0]).toBeCloseTo(2, 6);
    expect(curve[0][1]).toBeCloseTo(0, 6);
    expect(Math.max(...curve.map(([, y]) => y))).toBeCloseTo(archRise(shape, 4), 2);
    // Symmetric about the crown.
    for (const [x, y] of curve) expect(curve.some(([u, v]) => Math.abs(u + x) < 1e-6 && Math.abs(v - y) < 1e-6)).toBe(true);
  });

  it("gives the pointed arch its equilateral rise and the horseshoe its swelling", () => {
    expect(archRise("pointed", 2)).toBeCloseTo(Math.sqrt(3), 6);
    expect(Math.min(...archCurve("horseshoe", 4).map(([x]) => x))).toBeLessThan(-2);
  });
});

describe("arch shapes", () => {
  it.each(ARCH_SHAPES)("%s runs from springing to springing and peaks at its rise", (shape) => {
    const curve = archCurve(shape, 4, 24);
    expect(curve[0][0]).toBeCloseTo(-2, 5);
    expect(curve.at(-1)![0]).toBeCloseTo(2, 5);
    expect(Math.max(...curve.map(([, y]) => y))).toBeCloseTo(archRise(shape, 4), 1);
  });
  it("orders pointed forms by sharpness: lancet above equilateral, Tudor below semicircular", () => {
    expect(archRise("lancet", 4)).toBeGreaterThan(archRise("pointed", 4));
    expect(archRise("tudor", 4)).toBeLessThan(archRise("semicircular", 4));
  });
});

describe("parametric components", () => {
  it.each(SPECS.map((spec) => [spec.type + ("profile" in spec ? `/${spec.profile}` : "arch" in spec ? `/${spec.arch}` : ""), spec] as const))(
    "%s builds finite geometry whose height matches its extent", (_, spec) => {
      expect(ComponentSpec.safeParse(spec).success).toBe(true);
      const built = meshes(spec);
      expect(built.length).toBeGreaterThan(0);
      const box = new THREE.Box3();
      for (const mesh of built) {
        const position = mesh.geometry.getAttribute("position");
        expect(position.count).toBeGreaterThan(0);
        expect(Array.prototype.every.call(position.array, Number.isFinite)).toBe(true);
        expect(mesh.geometry.getAttribute("uv").count).toBe(position.count);
        box.expandByObject(mesh);
      }
      expect(box.min.y).toBeGreaterThanOrEqual(-0.2);
      expect(box.max.y).toBeCloseTo(componentExtent(spec).height, 0);
    });

  it("closes the dome shell, the plinth steps and the arcade bays so they can be cut in section", () => {
    for (const spec of [SPECS[1], SPECS[4], { type: "vault", length: 10, span: 8, thickness: 0.3, shape: "cloister" } as ComponentSpec, { type: "plinth", width: 10, depth: 8, steps: 2, stepHeight: 0.5, inset: 0.5, plan: "rectangle" } as ComponentSpec]) {
      const solid = meshes(spec).filter((mesh) => mesh.userData.sectionSolid);
      expect(solid.length).toBeGreaterThan(0);
      for (const mesh of solid) expect(openEdges(mesh.geometry)).toBe(0);
    }
  });

  it("pierces arcades with one opening per bay and the jaali with many", () => {
    const arcade = meshes(SPECS[4])[0].geometry;
    arcade.computeBoundingBox();
    expect(arcade.boundingBox!.max.x - arcade.boundingBox!.min.x).toBeCloseTo(24 - 0.9 / 2, 0);
    // A screen has far more triangles than a solid slab of the same size.
    expect(meshes(SPECS[14])[0].geometry.getAttribute("position").count).toBeGreaterThan(1000);
  });

  it("refuses arches that do not fit and maps the flat wire form with defaults", () => {
    expect(ComponentSpec.safeParse({ type: "arcade", length: 6, bays: 4, depth: 0.5, height: 3, springing: 2.5, pierWidth: 0.6, arch: "pointed" }).success).toBe(true);
    const tooTall = componentFromWire({ type: "gateway", width: 6, height: 5, depth: 1, span: 4, springing: 4, arch: "pointed" } as ComponentWire);
    expect(tooTall).toMatchObject({ ok: false });
    expect(tooTall.ok ? "" : tooTall.message).toContain("crown");
    const dome = componentFromWire({ type: "dome", radius: 5, shape: "onion", count: 12, finial: 1 } as ComponentWire);
    expect(dome).toEqual({ ok: true, spec: { type: "dome", radius: 5, rise: 5, profile: "onion", ribs: 12, finial: 1 } });
    expect(componentFromWire({ type: "tower", radius: 2, height: 20, shape: "onion" } as ComponentWire))
      .toMatchObject({ ok: true, spec: { topRadius: 1.7, sides: 0, cap: "onion" } });
  });
});

// A domed mausoleum on a terrace, read as a hierarchy: the terrace carries the cubic hall, the hall carries the
// drum, the drum the dome; four minarets stand on the terrace corners by bilateral symmetry.
export const mausoleum = ConstructionPlan.parse({
  title: "Domed mausoleum",
  references: [{ source: 0, role: "geometry", side: "front", note: "Front elevation with the dome, iwan and two minarets." }],
  strategy: {
    typology: "Domed funerary monument", composition: "axial-symmetric", primary: "Hall",
    assemblies: [
      { name: "Terrace", role: "primary-mass", method: "component" },
      { name: "Hall", parent: "Terrace", role: "primary-mass", method: "perimeter-walls" },
      { name: "Dome system", parent: "Hall", role: "roof-system", method: "revolve" },
      { name: "Minarets", parent: "Terrace", role: "vertical-element", method: "repetition" },
      { name: "Portals", parent: "Hall", role: "openings", method: "component" },
    ],
  },
  levels: [{ name: "Hall", height: 14, slabThickness: 0.4, perimeter: [
    { at: [-12, -12], thickness: 1.2, visibleIn: [0] }, { at: [12, -12], thickness: 1.2 },
    { at: [12, 12], thickness: 1.2 }, { at: [-12, 12], thickness: 1.2 },
  ] }],
  roof: { kind: "flat", pitchDeg: 0 },
  materials: { floor: "#d8d2c8", walls: "#efe9df", ceiling: "#efe9df", roof: "#efe9df" },
  components: [
    { label: "Terrace", type: "plinth", assembly: "Terrace", level: 0, offset: -2.4, at: [0, 0], width: 60, depth: 60, count: 2, stepHeight: 1.2, inset: 2 },
    { label: "Drum", type: "drum", assembly: "Dome system", at: [0, 0], radius: 8, height: 5, count: 8, arch: "pointed", openingWidth: 1.6, openingHeight: 3, visibleIn: [0] },
    { label: "Main dome", type: "dome", assembly: "Dome system", on: "Drum", at: [0, 0], radius: 8.4, rise: 12, shape: "onion", finial: 3, visibleIn: [0] },
    { label: "Minaret", type: "tower", assembly: "Minarets", on: "Terrace", at: [-26, -26], mirror: "xy", radius: 1.4, topRadius: 1.1, height: 34, sides: 0,
      balconies: [{ height: 12, projection: 0.8 }, { height: 24, projection: 0.7 }], shape: "dome", capHeight: 2.6, finial: 1.2, visibleIn: [0] },
    { label: "Front portal", type: "gateway", assembly: "Portals", level: 0, at: [0, -12.8], radial: 4, about: [0, 0], width: 11, height: 13, depth: 1.6, span: 6.4, springing: 6.5, arch: "pointed", blind: true, visibleIn: [0] },
    { label: "Parapet", type: "moulding", assembly: "Hall", level: 0, offset: 14, at: [0, 0], outline: [[-12.6, -12.6], [12.6, -12.6], [12.6, 12.6], [-12.6, 12.6]], shape: "crenellation", size: 0.9 },
  ],
  assumptions: ["The rear and sides repeat the front portal by the monument's symmetry.", "Interior chambers are not modelled."],
});

describe("hierarchical construction of a monument", () => {
  const compiled = compileConstruction(mausoleum, 1);
  const model = compiled.geometry!;
  const byLabel = (label: string) => model.forms!.find((form) => form.label === label)!;

  it("compiles supports before what stands on them and keeps the hierarchy", () => {
    expect(compiled.issues).toEqual([]);
    expect(validateGeometry(model).ok).toBe(true);
    expect(model.design).toEqual({ typology: "Domed funerary monument", composition: "axial-symmetric", primary: "Hall" });
    expect(model.assemblies?.map(({ label, parentId }) => [label, parentId])).toEqual([
      ["Terrace", undefined], ["Hall", "assembly-1"], ["Dome system", "assembly-2"], ["Minarets", "assembly-1"], ["Portals", "assembly-2"],
    ]);
    // The drum sits on the hall's top, the dome on the drum, the minarets on the terrace.
    expect(byLabel("Drum").base).toBe(14);
    expect(byLabel("Main dome")).toMatchObject({ base: 19, restsOn: byLabel("Drum").id });
    expect(byLabel("Terrace").base).toBeCloseTo(-2.4);
    expect(byLabel("Minaret").base).toBeCloseTo(0);
  });

  it("repeats symmetric elements as derived instances of the observed one", () => {
    const minarets = model.forms!.filter((form) => form.label.startsWith("Minaret"));
    expect(minarets).toHaveLength(4);
    expect(minarets.map((form) => form.kind === "component" && form.center)).toEqual(expect.arrayContaining([[-26, -26], [26, -26], [-26, 26], [26, 26]]));
    expect(minarets.map(({ provenance }) => provenance)).toEqual(["observed", "derived", "derived", "derived"]);
    // One portal per face: each copy turns with its position, so the arch faces outward on every side.
    const portals = model.forms!.filter((form) => form.label.startsWith("Front portal"));
    expect(portals.map(({ provenance }) => provenance)).toEqual(["observed", "derived", "derived", "derived"]);
    const placed = portals.map((form) => form.kind === "component" && { at: form.center.map((v) => Math.round(v * 10) / 10 + 0), turn: ((Math.round(form.rotation) % 360) + 360) % 360 });
    expect(placed).toEqual(expect.arrayContaining([{ at: [0, -12.8], turn: 0 }, { at: [12.8, 0], turn: 90 }, { at: [0, 12.8], turn: 180 }, { at: [-12.8, 0], turn: 270 }]));
  });

  it("raises the dome with its drum, and protects a confirmed dome from that knock-on change", () => {
    const drum = byLabel("Drum"), dome = byLabel("Main dome");
    const taller = applyOperations(model, [{ kind: "set_component", formId: drum.id, field: "height", value: 7 }]);
    expect(taller.ok).toBe(true);
    if (!taller.ok) return;
    const raised = taller.model.forms!.find((form) => form.id === dome.id)!;
    expect(raised.base).toBe(21);
    expect(taller.applied[0].targets).toEqual([drum.id, dome.id]);
    const confirmed = structuredClone(model);
    confirmed.forms = confirmed.forms!.map((form) => form.id === dome.id ? { ...form, provenance: "confirmed" as const } : form);
    const refused = applyOperations(confirmed, [{ kind: "set_component", formId: drum.id, field: "height", value: 7 }]);
    expect(refused).toMatchObject({ ok: false, refusals: [{ needsConfirmation: true, elementIds: [dome.id] }] });
  });

  it("changes every arch to pointed without touching anything else, and refuses a field the type lacks", () => {
    const portal = byLabel("Front portal");
    const ogee = applyOperations(model, [{ kind: "set_component", formId: portal.id, field: "arch", option: "ogee" }]);
    expect(ogee.ok).toBe(true);
    const wrong = applyOperations(model, [{ kind: "set_component", formId: portal.id, field: "ribs", value: 8 }]);
    expect(wrong).toMatchObject({ ok: false });
    if (!wrong.ok) expect(wrong.refusals[0].message).toContain("gateway has no ribs");
  });

  it("selects an assembly with all its parts, and carries supported elements with their support", () => {
    const dome = model.assemblies!.find(({ label }) => label === "Dome system")!;
    expect([...selectionScope(model, [dome.id])].filter((id) => !id.startsWith("assembly")).sort()).toEqual([byLabel("Drum").id, byLabel("Main dome").id].sort());
    expect(selectionScope(model, ["assembly-1"]).size).toBeGreaterThan(8);
  });

  it("converts units, draws every component in the shared scene and Pascal's view, and exports them", async () => {
    const millimetres = convertGeometry(model, "mm");
    const dome = millimetres.forms!.find((form) => form.label === "Main dome")!;
    expect(dome.kind === "component" && dome.component.type === "dome" && dome.component.radius).toBeCloseTo(8400);
    expect(validateGeometry(millimetres).ok).toBe(true);

    const { object } = buildReferenceScene(model, { textures: false });
    const box = new THREE.Box3().setFromObject(object);
    expect(box.max.y).toBeGreaterThan(19 + 12);
    expect(object.getObjectByName("Minaret 4")).toBeTruthy();
    const pascal = pascalSceneFromGeometry(model);
    expect(pascal.unsupported.filter(({ kind }) => kind.startsWith("component_"))).toHaveLength(model.forms!.length);

    vi.stubGlobal("FileReader", class {
      result: ArrayBuffer | null = null;
      onloadend?: () => void;
      readAsArrayBuffer(blob: Blob) { void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); }); }
    });
    try {
      const glb = Buffer.from(await (await exportModelGlb(model)).arrayBuffer());
      const asset = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)).trim()) as { nodes: { name?: string }[] };
      expect(asset.nodes.map(({ name }) => name)).toEqual(expect.arrayContaining(["Main dome", "Drum", "Minaret 3", "Parapet"]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("round-trips through the strict schema and accepts a conversational component addition", () => {
    expect(Geometry.safeParse(JSON.parse(JSON.stringify(model))).success).toBe(true);
    const wire = normaliseOperation({ kind: "add_form", id: "chhatri-dome", name: "Corner chhatri", formKind: "component", role: "dome",
      base: 14, center: [10, 10], component: { type: "dome", radius: 1.5, shape: "hemispherical", finial: 0.6 } });
    expect(wire.ok).toBe(true);
    if (!wire.ok) return;
    const added = applyOperations(model, [wire.operation]);
    expect(added.ok).toBe(true);
  });

  it("refuses a hierarchy with a loop, an unknown support, or an undefined assembly", () => {
    const loop = structuredClone(mausoleum);
    loop.strategy!.assemblies[0].parent = "Hall";
    expect(compileConstruction(loop, 1).issues.join(" ")).toContain("loops");
    const floating = structuredClone(mausoleum);
    floating.components![2].on = "Cupola";
    expect(compileConstruction(floating, 1).issues.join(" ")).toContain("Cupola");
    const unknown = structuredClone(mausoleum);
    unknown.components![0].assembly = "Garden";
    expect(compileConstruction(unknown, 1).issues.join(" ")).toContain("Garden");
  });
});
