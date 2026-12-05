import { describe, expect, it } from "vitest";
import { LatheGeometry, Vector2 } from "three";
import { buildTajDome } from "@/lib/architecture/taj-dome";
import { compileConstruction } from "@/lib/vision/construction";
import { executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { Geometry } from "@/lib/vision/schemas";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

describe("pinned Taj Mahal dome shell", () => {
  it("preserves the upstream builder's actual mesh and allows scaling and placement", () => {
    const radius = 14.5;
    const expected = new LatheGeometry([[0.86, 0], [0.98, 0.18], [1.06, 0.45], [1, 0.75], [0.8, 1.05], [0.5, 1.32], [0.22, 1.58], [0.06, 1.78], [0, 1.85]].map(([r, y]) => new Vector2(r * radius, y * radius)), 48);
    const form = buildTajDome({ id: "dome", radius, center: [4, -7], base: 12 });
    if (form.kind !== "mesh") throw new Error("Expected mesh form.");
    const source = expected.getAttribute("position");
    expect(form.vertices).toHaveLength(source.count);
    expect(form.indices).toEqual(Array.from(expected.index!.array));
    for (let i = 0; i < source.count; i++) {
      expect(form.vertices[i][0]).toBeCloseTo(source.getX(i) + 4, 5);
      expect(form.vertices[i][1]).toBeCloseTo(-source.getZ(i) - 7, 5);
      expect(form.vertices[i][2]).toBeCloseTo(source.getY(i), 5);
    }
    const small = buildTajDome({ id: "smaller", radius: radius / 2, center: [0, 0], base: 0 });
    if (small.kind !== "mesh") throw new Error("Expected mesh form.");
    expect(small.vertices[0][2]).toBeCloseTo(form.vertices[0][2] / 2);
    expected.dispose();
  });

  it("places the upstream shell on a compiled model and preserves it through canonical serialization", () => {
    const compiled = compileConstruction(benchmarks[0].plan, benchmarks[0].sources);
    if (!compiled.geometry) throw new Error(compiled.issues.join("; "));
    const ctx: ArchitecturalToolContext = { sourceCount: 0, model: compiled.geometry, compiledPlan: benchmarks[0].plan };
    const result = executeArchitecturalTool("place_taj_dome_shell", { id: "taj-shell", radius: 3, center: [0, 0], base: 5 }, ctx);
    expect(result.ok).toBe(true);
    const restored = Geometry.parse(JSON.parse(JSON.stringify(ctx.model)));
    const form = restored.forms?.find(({ id }) => id === "taj-shell");
    expect(form?.kind).toBe("mesh");
    if (form?.kind === "mesh") expect(form.sourceProgram).toContain("taj-mahal/onionDome");
    expect(ctx.editsSinceCompilation?.[0].kind).toBe("add_form");
    const duplicate = executeArchitecturalTool("place_taj_dome_shell", { id: "taj-shell", radius: 3, center: [0, 0], base: 5 }, ctx);
    expect(duplicate.ok).toBe(false);
  });
});
