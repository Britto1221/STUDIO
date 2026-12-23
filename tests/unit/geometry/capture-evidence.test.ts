import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compileConstruction } from "@/lib/vision/construction";
import { buildReferenceScene } from "@/lib/geometry/reference-scene";
import { measureScenePerformance } from "@/lib/geometry/performance";
import { renderModelViews } from "@/lib/geometry/software-render";
import { inspectModel } from "@/lib/architecture/inspect";
import { evaluateArchitecturalQuality, REQUIRED_INSPECTION_VIEWPOINTS } from "@/lib/agent/quality-evaluation";
import { benchmarks } from "../../fixtures/architecture/benchmarks";

describe("quality engineering visual evidence capture", () => {
  it("writes genuine multi-view PNGs and dual evaluation JSON for A-residence", () => {
    const outDir = join(process.cwd(), "docs", "validation", "quality-engineering");
    mkdirSync(outDir, { recursive: true });
    const fixture = benchmarks[0];
    const compiled = compileConstruction(fixture.plan, fixture.sources);
    expect(compiled.geometry).not.toBeNull();
    const model = {
      ...compiled.geometry!,
      sceneSettings: { lightingPreset: "daylight" as const, preferredView: "perspective" as const },
    };
    const views = [
      ...renderModelViews(model, REQUIRED_INSPECTION_VIEWPOINTS.slice(0, 4), { width: 640, height: 420 }),
      ...renderModelViews(model, REQUIRED_INSPECTION_VIEWPOINTS.slice(4), { width: 640, height: 420 }),
    ];
    for (const v of views) {
      writeFileSync(join(outDir, `a-residence-${v.view}.png`), Buffer.from(v.pngBase64, "base64"));
    }
    const golden = renderModelViews(
      { ...model, sceneSettings: { lightingPreset: "golden-hour", preferredView: "perspective" } },
      ["perspective"],
      { width: 640, height: 420 },
    );
    writeFileSync(join(outDir, "a-residence-golden-hour.png"), Buffer.from(golden[0].pngBase64, "base64"));

    const built = buildReferenceScene(model, { textures: true, relief: true, detail: 3 });
    const perfDesktop = measureScenePerformance(built.object, { target: "desktop" });
    const perfMobile = measureScenePerformance(built.object, { target: "mobile" });
    const inspection = inspectModel(model);
    const evaluation = evaluateArchitecturalQuality(model, inspection, {
      capturedViews: [...REQUIRED_INSPECTION_VIEWPOINTS],
      performance: perfDesktop,
      requireAllViewpoints: true,
    });
    writeFileSync(
      join(outDir, "a-residence-evaluation.json"),
      JSON.stringify({ perfDesktop, perfMobile, inspectionCounts: inspection.counts, evaluation }, null, 2),
    );
    expect(views.length).toBe(7);
    expect(evaluation.viewpointCoverage.complete).toBe(true);
  });
});
