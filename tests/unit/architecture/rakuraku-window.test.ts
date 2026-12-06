import { describe, expect, it, vi } from "vitest";
import { canonicalRakurakuWindow } from "@/lib/architecture/rakuraku-window";
import { compileConstruction } from "@/lib/vision/construction";
import { applyOperations, selectionScope } from "@/lib/model/operations";
import { Geometry } from "@/lib/vision/schemas";
import { exportModelGlb } from "@/features/vision/export/model";
import { benchmarks } from "../../fixtures/architecture/benchmarks";
import { executeArchitecturalTool } from "@/lib/vision/tools";

const input = { id: "window", center: [4, 2] as [number, number], base: 0, rotation: 0,
  kind: "double-sliding" as const, width: 1.6, height: 1.1, sillHeight: 0.8,
  frameWidth: 0.025, frameDepth: 0.07 };

describe("pinned rakuraku-IFC window construction", () => {
  it("discovers executable source builders for missing envelope and circulation parts", () => {
    const result = executeArchitecturalTool("retrieve_architectural_knowledge", {
      query: "courtyard building", missing: ["sliding windows", "guardrails"],
    }, { sourceCount: 0 });
    expect(result).toMatchObject({ ok: true, data: { sourceAssemblies: expect.arrayContaining([
      expect.objectContaining({ tool: "place_rakuraku_window" }),
      expect.objectContaining({ tool: "place_rakuraku_handrail" }),
    ]) } });
  });
  it("places selectable source frame, sashes and glass, persists and exports", async () => {
    const source = canonicalRakurakuWindow(input);
    expect(source.assemblies.map(({ label }) => label)).toEqual(expect.arrayContaining([expect.stringContaining("glass"), expect.stringContaining("sash")]));
    expect(source.materials.some(({ material }) => material === "glass")).toBe(true);
    const built = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry!;
    const ctx = { sourceCount: 0, model: built };
    expect(executeArchitecturalTool("place_rakuraku_window", input, ctx)).toMatchObject({
      ok: true, data: { source: "rakuraku-IFC/generateWindow@7493d246" },
    });
    const candidate = Geometry.parse({ ...built, assemblies: [...(built.assemblies ?? []), ...source.assemblies],
      elementMaterials: [...(built.elementMaterials ?? []), ...source.materials] });
    const placed = applyOperations(candidate, source.forms.map((form) => ({ kind: "add_form" as const, form })));
    if (!placed.ok) throw new Error(JSON.stringify(placed.refusals));
    const restored = Geometry.parse(JSON.parse(JSON.stringify(placed.model)));
    const glass = restored.assemblies!.find(({ label }) => label.includes("glass"))!;
    expect(selectionScope(restored, [glass.id]).size).toBeGreaterThan(0);
    vi.stubGlobal("FileReader", class { result: ArrayBuffer | null = null; onloadend?: () => void;
      readAsArrayBuffer(blob: Blob) { void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); }); } });
    try {
      const glb = Buffer.from(await (await exportModelGlb(restored)).arrayBuffer());
      expect(glb.subarray(0, 4).toString()).toBe("glTF");
      const json = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)).trim()) as { nodes: { name?: string }[] };
      expect(json.nodes.some(({ name }) => name?.includes("Window glass"))).toBe(true);
    } finally { vi.unstubAllGlobals(); }
  });

  it("adapts source proportions and variant without losing bounds", () => {
    const sliding = canonicalRakurakuWindow(input);
    const fixed = canonicalRakurakuWindow({ ...input, kind: "fixed", width: 2.2, rotation: 45, center: [7, 2] });
    expect(fixed.forms.length).toBeLessThan(sliding.forms.length);
    expect(fixed.forms[0].kind === "mesh" && sliding.forms[0].kind === "mesh" && fixed.forms[0].vertices[0])
      .not.toEqual(sliding.forms[0].kind === "mesh" ? sliding.forms[0].vertices[0] : null);
    expect(() => canonicalRakurakuWindow({ ...input, width: 100 })).toThrow();
  });
});
