import { InstancedMesh, Matrix4, Mesh, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { evaluateExpression, ExpressionError } from "@/lib/vision/expr";
import { buildFormMesh } from "@/lib/geometry/parametric-form";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { exportModelGlb } from "@/features/vision/export/model";
import { compileConstruction } from "@/lib/vision/construction";
import { ConstructionPlan } from "@/lib/vision/construction-schema";
import { validateGeometry } from "@/lib/geometry/validate";
import { MeshStandardMaterial } from "three";

const basePlan = (overrides: Partial<ConstructionPlan> = {}): ConstructionPlan => ConstructionPlan.parse({
  title: "DSL test", references: [], assumptions: [],
  levels: [{ name: "Ground", height: 4, slabThickness: 0.25,
    perimeter: [[-30, -30], [30, -30], [30, 30], [-30, 30]].map((at) => ({ at, thickness: 0.25 })) }],
  roof: { kind: "none", pitchDeg: 0 },
  materials: { floor: "#bbbbbb", walls: "#eeeeee", ceiling: "#ffffff", roof: "#888888" },
  ...overrides,
});

describe("bounded math expression evaluator", () => {
  it("evaluates nested arithmetic, trig, clamp and variables safely", () => {
    const vars = new Map([["span", 12], ["angle", 30], ["depth", 1.5]]);
    expect(evaluateExpression("span / 8 + clamp(depth * 2, 1, 2.5)", vars)).toBeCloseTo(4);
    expect(evaluateExpression("sin(angle * pi / 180) * span", vars)).toBeCloseTo(6);
    expect(evaluateExpression("2 ^ 3 + max(1, 4, 2)", vars)).toBe(12);
  });

  it("rejects division by zero, unknown symbols, and oversized expressions", () => {
    const vars = new Map([["x", 0]]);
    expect(() => evaluateExpression("10 / x", vars)).toThrow(ExpressionError);
    expect(() => evaluateExpression("process.exit(1)", vars)).toThrow(ExpressionError);
    expect(() => evaluateExpression("1 + ".repeat(60) + "1", vars)).toThrow(ExpressionError);
  });
});

describe("general architectural DSL geometry operations", () => {
  const mat = new MeshStandardMaterial({ color: "#cccccc" });

  it("builds extrude (solid, holes, taper, twist, shell thickness, boolean subtract, offset) and clips planes", () => {
    const plan = basePlan({
      forms: [
        {
          label: "Atrium core", kind: "extrude", role: "atrium", level: 0,
          outline: [[-6, -6], [6, -6], [6, 6], [-6, 6]],
          subtractOutlines: [[[-2, -2], [2, -2], [2, 2], [-2, 2]]],
          offsetBy: 0.5,
          height: 8,
          clip: [{ normal: [0, 0, 1], offset: 6 }],
        },
        {
          label: "Twisted shell", kind: "extrude", role: "tower", level: 0,
          outline: [[-4, -4], [4, -4], [4, 4], [-4, 4]],
          height: 12, taper: 0.7, twist: 45, thickness: 0.35,
        },
      ],
    });
    const compiled = compileConstruction(plan, 0);
    if (!compiled.geometry) throw new Error(compiled.issues.join("\n"));
    const core = compiled.geometry.forms!.find((f) => f.label === "Atrium core")!;
    const shell = compiled.geometry.forms!.find((f) => f.label === "Twisted shell")!;
    expect(core.kind).toBe("extrude");
    if (core.kind === "extrude") {
      expect(core.holes?.length).toBe(1);
    }
    const coreMesh = buildFormMesh(core, mat).children[0] as Mesh;
    coreMesh.geometry.computeBoundingBox();
    // Clipped at elevation 6 above base 0:
    expect(coreMesh.geometry.boundingBox!.max.y).toBeCloseTo(6, 2);

    const shellMesh = buildFormMesh(shell, mat).children[0] as Mesh;
    shellMesh.geometry.computeBoundingBox();
    expect(shellMesh.geometry.boundingBox!.max.y).toBeCloseTo(12, 2);
  });

  it("builds 3D custom-section sweeps, shelled lofts, partial-start revolutions and custom indexed meshes", () => {
    const plan = basePlan({
      forms: [
        {
          label: "Arched truss chord", kind: "sweep", role: "truss", level: 0,
          curve: "polyline", points: [[-10, 0], [0, 0], [10, 0]], elevations: [2, 6, 2],
          section: [[-0.5, 0], [0.5, 0], [0.25, 0.5], [0.5, 1], [-0.5, 1], [-0.25, 0.5]],
          width: 0.6, height: 0.8, twist: 15,
        },
        {
          label: "Double curved shell", kind: "loft", role: "shell", level: 0, smooth: true, thickness: 0.25, openEnds: true,
          profiles: [
            { elevation: 3, outline: [[-8, -5], [8, -5], [8, 5], [-8, 5]] },
            { elevation: 7, outline: [[-6, -4], [6, -4], [6, 4], [-6, 4]] },
          ],
        },
        {
          label: "Shelled partial dome", kind: "revolve", role: "dome", level: 0,
          center: [0, 0], profile: [[0.5, 4], [4, 2], [5, 0]], angle: 180, startAngle: 45, thickness: 0.2,
        },
        {
          label: "Hypar canopy", kind: "mesh", role: "canopy", level: 0, doubleSided: true,
          vertices: [[-5, -5, 4], [5, -5, 7], [5, 5, 4], [-5, 5, 7]],
          indices: [0, 1, 2, 0, 2, 3],
        },
      ],
    });
    const compiled = compileConstruction(plan, 0);
    if (!compiled.geometry) throw new Error(compiled.issues.join("\n"));
    expect(validateGeometry(compiled.geometry).ok).toBe(true);
    const scene = buildReferenceScene(compiled.geometry, { textures: false });
    for (const label of ["Arched truss chord", "Double curved shell", "Shelled partial dome", "Hypar canopy"]) {
      expect(scene.object.getObjectByProperty("name", label)).toBeTruthy();
    }
  });

  it("expands pathArray, surfaceArray, expressions, and GPU-instanced assemblies cleanly", async () => {
    const plan = basePlan({
      programs: {
        definitions: [
          {
            key: "fin", label: "Shading fin", role: "envelope",
            variables: [{ name: "depth", initial: 0.4, min: 0.1, max: 3 }],
            forms: [
              {
                key: "blade",
                form: {
                  label: "Fin blade", kind: "extrude", role: "screen",
                  outline: [[-0.04, -0.2], [0.04, -0.2], [0.04, 0.2], [-0.04, 0.2]],
                  height: 3.2,
                },
                bindings: [{ field: "twist", expr: "clamp(depth * 20, 5, 45)" }],
              },
            ],
          },
          {
            key: "bay", label: "Structural bay", role: "roof-system",
            variables: [{ name: "span", initial: 8, min: 2, max: 30 }],
            forms: [
              {
                key: "rib",
                form: {
                  label: "Roof rib", kind: "sweep", role: "truss", curve: "polyline",
                  points: [[0, 0], [0, 8]], elevations: [0, 2], width: 0.25, height: 0.4,
                },
                bindings: [{ field: "height", expr: "span / 16 + 0.1" }],
              },
            ],
            components: [
              {
                key: "seat",
                component: { type: "seating", label: "Bay seating", at: [0, 1], rows: 4, width: 4 },
              },
            ],
          },
        ],
        instances: [
          {
            key: "fins", definition: "fin", at: [0, 0], level: 0, instanced: true,
            arguments: [{ name: "depth", expr: "1.2 + 0.3" }],
            pathArray: { curve: "arc", points: [[-12, -10], [0, -16], [12, -10]], count: 16, alignTangent: true },
          },
          {
            key: "skylights", definition: "fin", at: [0, 0], level: 0, offset: 4, instanced: true,
            surfaceArray: { corners: [[-8, -8, 0], [8, -8, 0], [8, 8, 1.5], [-8, 8, 1.5]], uCount: 4, vCount: 3 },
          },
          {
            key: "bays", definition: "bay", at: [0, 0], level: 0, offset: 4,
            radial: { count: 4, radius: 12, step: 90 },
          },
        ],
      },
    });

    const compiled = compileConstruction(plan, 0);
    if (!compiled.geometry) throw new Error(compiled.issues.join("\n"));
    const model = compiled.geometry;
    // Compact representation: pathArray (16) and surfaceArray (12) each stored as ONE Form with instances!
    const finsForm = model.forms!.find((f) => f.id === "prog.fins.blade")!;
    const skyForm = model.forms!.find((f) => f.id === "prog.skylights.blade")!;
    expect(finsForm.instances).toHaveLength(16);
    expect(skyForm.instances).toHaveLength(12);
    expect(finsForm.kind === "extrude" && finsForm.twist).toBeCloseTo(30);

    // Build scene and verify GPU InstancedMesh + instanceIds + GLB EXT_mesh_gpu_instancing export!
    const scene = buildReferenceScene(model, { textures: false });
    const instanced = scene.object.getObjectsByProperty("isInstancedMesh", true) as InstancedMesh[];
    // 16 fins + 12 skylights + 4 radial seating blocks (seat shell + articulated frame at detail 4) = 10 InstancedMeshes!
    expect(instanced.length).toBe(10);
    const finMesh = instanced.find((m) => m.userData.id === "prog.fins.blade")!;
    expect(finMesh.count).toBe(16);
    expect(finMesh.userData.instanceIds).toHaveLength(16);
    const m = new Matrix4();
    finMesh.getMatrixAt(0, m);
    expect(new Vector3().setFromMatrixPosition(m).x).toBeCloseTo(-12, 1);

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
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, header.getUint32(12, true))));
      expect(json.extensionsUsed).toContain("EXT_mesh_gpu_instancing");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
