import { describe, expect, it, vi } from "vitest";
import { canonicalRakurakuHandrail } from "@/lib/architecture/rakuraku-handrail";
import { compileConstruction } from "@/lib/vision/construction";
import { applyOperations } from "@/lib/model/operations";
import { Geometry } from "@/lib/vision/schemas";
import { benchmarks } from "../../fixtures/architecture/benchmarks";
import { exportModelGlb } from "@/features/vision/export/model";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";

const input = { id: "guard", center: [3, 2] as [number, number], base: 3, rotation: 0,
  length: 4, railHeight: 0.9, railDiameter: 0.034, postPitch: 0.9, midRails: 1, toeboard: true };

describe("pinned rakuraku-IFC handrail construction", () => {
  it("places source construction through the architectural tool and preserves the compiled model", () => {
    const ctx: ArchitecturalToolContext = { sourceCount: 0, model: compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry! };
    const placement = executeArchitecturalTool("place_rakuraku_handrail", input, ctx);
    if (!placement.ok) throw new Error(placement.error);
    expect(ctx.model?.forms?.some((form) => form.kind === "mesh" && form.sourceProgram?.includes("rakuraku-IFC"))).toBe(true);
    const before = ctx.model;
    expect(executeArchitecturalTool("place_rakuraku_handrail", { ...input, length: 200 }, ctx).ok).toBe(false);
    expect(ctx.model).toBe(before);
  });
  it("executes source solids and stores independently selectable rail and post forms", async () => {
    const source = canonicalRakurakuHandrail(input);
    expect(source.forms.length).toBeGreaterThan(5);
    expect(source.assemblies.some(({ label }) => label.includes("post"))).toBe(true);
    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources).geometry!;
    const candidate = Geometry.parse({ ...compiled, assemblies: [...(compiled.assemblies ?? []), ...source.assemblies],
      elementMaterials: [...(compiled.elementMaterials ?? []), ...source.materials] });
    const placed = applyOperations(candidate, source.forms.map((form) => ({ kind: "add_form" as const, form })));
    if (!placed.ok) throw new Error(JSON.stringify(placed.refusals));
    expect(Geometry.safeParse(JSON.parse(JSON.stringify(placed.model))).success).toBe(true);
    vi.stubGlobal("FileReader", class {
      result: ArrayBuffer | null = null;
      onloadend?: () => void;
      readAsArrayBuffer(blob: Blob) { void blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onloadend?.(); }); }
    });
    try {
      const glb = Buffer.from(await (await exportModelGlb(placed.model)).arrayBuffer());
      expect(glb.subarray(0, 4).toString()).toBe("glTF");
      const json = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)).trim()) as { nodes: { name?: string }[] };
      expect(json.nodes.some(({ name }) => name?.includes("Handrail top-rail"))).toBe(true);
    } finally { vi.unstubAllGlobals(); }
    const post = source.forms.find(({ label }) => label.includes("post"))!;
    const edited = applyOperations(placed.model, [{ kind: "remove_form", formId: post.id, acknowledge: true }], { selection: [post.assemblyId!] });
    expect(edited.ok).toBe(true);
    if (edited.ok) expect(edited.model.forms?.some(({ id }) => id === post.id)).toBe(false);
  });

  it("rebuilds from changed parameters and rejects unbounded source expansion", () => {
    const short = canonicalRakurakuHandrail(input);
    const long = canonicalRakurakuHandrail({ ...input, length: 6, postPitch: 0.6, center: [9, 2], rotation: 45 });
    expect(long.forms.length).toBeGreaterThan(short.forms.length);
    expect(long.forms[0].kind === "mesh" && short.forms[0].kind === "mesh" && long.forms[0].vertices[0]).not.toEqual(short.forms[0].kind === "mesh" ? short.forms[0].vertices[0] : null);
    expect(() => canonicalRakurakuHandrail({ ...input, length: 200 })).toThrow();
  });
});
