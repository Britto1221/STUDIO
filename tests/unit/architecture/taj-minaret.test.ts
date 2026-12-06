import { describe, expect, it, vi } from "vitest";
import { Box3, Mesh, Vector3, type Object3D } from "three";
import { canonicalTajMinaret } from "@/lib/architecture/taj-minaret-canonical";
import { tajMinaret } from "@/lib/architecture/vendor/monuments/details/taj-mahal.js";
import { compileConstruction } from "@/lib/vision/construction";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { Geometry } from "@/lib/vision/schemas";
import { benchmarks } from "../../fixtures/architecture/benchmarks";
import { exportModelGlb } from "@/features/vision/export/model";
import { selectionScope } from "@/lib/model/operations";

describe("source Taj minaret assembly", () => {
  it("retrieves the source builder and its parameter schema for an explicit Taj minaret request", () => {
    const result = executeArchitecturalTool("retrieve_architectural_knowledge", { query: "Use a Taj Mahal minaret" }, { sourceCount: 0 });
    expect(result).toMatchObject({ ok: true, data: { sourceAssemblies: [{ id: "taj-mahal-minaret", tool: "place_taj_minaret_assembly", parameters: { type: "object" } }] } });
  });
  it("preserves every upstream triangle and adapts its height and placement", () => {
    const source = tajMinaret(0) as Object3D;
    const bounds = new Box3().setFromObject(source);
    let sourceTriangles = 0;
    source.traverse((node) => { if (node instanceof Mesh) sourceTriangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3; });
    const built = canonicalTajMinaret({ id: "tower", height: 20, center: [6, -4], base: 3, rotation: 0 });
    const meshes = built.forms.filter((form) => form.kind === "mesh");
    expect(meshes.reduce((sum, form) => sum + (form.kind === "mesh" ? form.indices.length / 3 : 0), 0)).toBe(sourceTriangles);
    const vertices = meshes.flatMap((form) => form.kind === "mesh" ? form.vertices : []);
    const expected: string[] = [];
    const scale = 20 / (bounds.max.y - bounds.min.y);
    const point = new Vector3();
    const key = (x: number, y: number, z: number) => [x, y, z].map((value) => value.toFixed(3)).join(",");
    source.updateMatrixWorld(true);
    source.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      const positions = node.geometry.getAttribute("position");
      const index = node.geometry.index;
      for (let i = 0; i < (index?.count ?? positions.count); i++) {
        point.fromBufferAttribute(positions, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
        expected.push(key(point.x * scale + 6, -point.z * scale - 4, (point.y - bounds.min.y) * scale + 3));
      }
    });
    expect(vertices.map(([x, y, z]) => key(x, y, z)).sort()).toEqual(expected.sort());
    const rotated = canonicalTajMinaret({ id: "turned", height: 20, center: [6, -4], base: 3, rotation: 90 });
    const rotatedVertices = rotated.forms.flatMap((form) => form.kind === "mesh" ? form.vertices : []);
    expect(rotatedVertices.map(([x, y, z]) => key(x, y, z)).sort()).toEqual(vertices.map(([x, y, z]) => key(6 - (y + 4), -4 + (x - 6), z)).sort());
    const heights = vertices.map((point) => point[2]);
    expect(Math.min(...heights)).toBeCloseTo(3, 3);
    expect(Math.max(...heights)).toBeCloseTo(23, 3);
    expect(bounds.max.y - bounds.min.y).toBeGreaterThan(30);
    expect(built.assemblies.map((item) => item.label)).toEqual(expect.arrayContaining(["Taj minaret minaret", "Taj minaret balcony"]));
    expect(meshes.every((form) => form.kind === "mesh" && form.sourceProgram?.includes("tajMinaret"))).toBe(true);
  }, 30_000);

  it("places, selects, serializes and exports the source assembly without changing walls", async () => {
    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!compiled.geometry) throw new Error(compiled.issues.join("; "));
    const walls = structuredClone(compiled.geometry.walls);
    const ctx: ArchitecturalToolContext = { sourceCount: 0, model: compiled.geometry, compiledPlan: benchmarks[0].plan };
    const args = { id: "minaret", height: 15, center: [3, 4], base: 0, rotation: 45 };
    expect(executeArchitecturalTool("place_taj_minaret_assembly", args, ctx)).toMatchObject({ ok: true });
    const restored = Geometry.parse(JSON.parse(JSON.stringify(ctx.model)));
    expect(restored.walls).toEqual(walls);
    expect(restored.forms?.some((form) => form.kind === "mesh" && form.sourceProgram?.includes("tajMinaret"))).toBe(true);
    const balcony = restored.assemblies?.find((assembly) => assembly.label === "Taj minaret balcony");
    expect(balcony && selectionScope(restored, [balcony.id]).size).toBeGreaterThan(1);
    vi.stubGlobal("FileReader", class {
      result: ArrayBuffer | null = null;
      onloadend?: () => void;
      readAsArrayBuffer(blob: Blob) { void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); }); }
    });
    try {
      const glb = Buffer.from(await (await exportModelGlb(restored)).arrayBuffer());
      expect(glb.subarray(0, 4).toString()).toBe("glTF");
      const json = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)).trim()) as { nodes: { name?: string }[] };
      expect(json.nodes.some((node) => node.name?.startsWith("Taj minaret balcony"))).toBe(true);
    } finally { vi.unstubAllGlobals(); }
    expect(executeArchitecturalTool("place_taj_minaret_assembly", args, ctx).ok).toBe(false);
  }, 30_000);
});
