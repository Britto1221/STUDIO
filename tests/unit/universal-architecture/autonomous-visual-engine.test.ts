import { describe, expect, it, vi } from "vitest";
import {
  bespokeToSharedScene,
  buildBespokeSceneSpec,
  buildInlineBespokeLibreChatArtifactBlock,
  classifySceneStrategy,
  compileBespokeSceneToThreeGroup,
  executeArchitectural3DTurn,
  generateAiBespokeSceneSpec,
  runAutonomousVisualRefinementLoop,
  selectInspectionViews,
  validateBespokeScene,
  type RenderedInspectionView,
} from "@/lib/universal-architecture";

function makeFakeViews(views: string[]): RenderedInspectionView[] {
  return views.map((v) => ({
    view: v as RenderedInspectionView["view"],
    mimeType: "image/png",
    base64Data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    width: 512,
    height: 384,
  }));
}

describe("Autonomous Architectural Generation & Visual Refinement Engine", () => {
  it("routes deterministic vs bespoke strategies accurately", () => {
    expect(classifySceneStrategy("Create a contemporary two-storey residence")).toBe("deterministic-v2");
    expect(classifySceneStrategy("Design a three-storey school with 12 classrooms")).toBe("deterministic-v2");
    expect(classifySceneStrategy("Design a 20-storey office tower")).toBe("deterministic-v2");
    expect(classifySceneStrategy("Build a Taj Mahal-inspired monument with reflecting pool")).toBe("bespoke-procedural");
    expect(classifySceneStrategy("Design a museum with a complex central atrium")).toBe("bespoke-procedural");
    expect(classifySceneStrategy("Create a sculptural twisting tower")).toBe("bespoke-procedural");
  });

  it("generates, validates, and compiles all 3 bespoke typologies to real Three.js Groups", () => {
    const cases = [
      { prompt: "Taj Mahal-inspired monument with four minarets and reflecting pool", typology: "monument" },
      { prompt: "Contemporary museum with a complex central atrium", typology: "museum" },
      { prompt: "Sculptural twisting architectural tower", typology: "sculptural_tower" },
    ] as const;

    for (const c of cases) {
      const spec = buildBespokeSceneSpec(c.prompt);
      expect(spec.typology).toBe(c.typology);
      const validation = validateBespokeScene(spec);
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);

      const group = compileBespokeSceneToThreeGroup(spec);
      expect(group.children.length).toBe(spec.components.length);
      expect(group.children[0]?.userData.componentId).toBe(spec.components[0]?.id);

      const shared = bespokeToSharedScene(spec, validation);
      expect(shared.strategy).toBe("bespoke-procedural");
      expect(shared.deterministicValid).toBe(true);
      expect(selectInspectionViews(shared)).toContain("perspective");
    }
  });

  it("generates all 3 deterministic BuildingV2 typologies cleanly via executeArchitectural3DTurn", async () => {
    const prompts = [
      "Create a contemporary two-storey residence with four bedrooms",
      "Design a three-storey school with classrooms and central corridor",
      "Create a 12-storey office tower with core",
    ];
    for (const p of prompts) {
      const res = await executeArchitectural3DTurn({ message: p });
      expect(res.handled).toBe(true);
      expect(res.payload.v2Validation.valid).toBe(true);
      expect(res.replyMarkdown).toContain(":::artifact{");
      expect(res.replyMarkdown).toContain("Dawn");
      expect(res.replyMarkdown).toContain("Moonlight");
    }
  });

  it("never claims inspection occurred when multimodal callback is missing or fails", async () => {
    const spec = buildBespokeSceneSpec("Taj Mahal monument");
    const scene = bespokeToSharedScene(spec, validateBespokeScene(spec));

    const skipped = await runAutonomousVisualRefinementLoop(scene);
    expect(skipped.inspectionPerformed).toBe(false);
    expect(skipped.stopReason).toBe("inspection-unavailable");
    expect(skipped.history[0]?.inspectionStatus).toBe("skipped");

    const failed = await runAutonomousVisualRefinementLoop(scene, {
      renderViews: async (_s, views) => makeFakeViews(views),
      invokeVisionCritique: async () => {
        throw new Error("OpenRouter vision timeout");
      },
    });
    expect(failed.inspectionPerformed).toBe(false);
    expect(failed.stopReason).toBe("inspection-failed");
    expect(failed.history[0]?.inspectionError).toContain("timeout");
  });

  it("performs targeted revision preserving unaffected components and stops early on convergence", async () => {
    const spec = buildBespokeSceneSpec("Taj Mahal monument");
    const originalDomeH = spec.components.find((c) => c.id === "central_dome")!.dimensions.height;
    const originalPlinthH = spec.components.find((c) => c.id === "red_plinth")!.dimensions.height;
    const scene = bespokeToSharedScene(spec, validateBespokeScene(spec));

    const invokeVisionCritique = vi
      .fn()
      .mockResolvedValueOnce({
        summary: "Central dome reads slightly low relative to the sanctum massing.",
        overallScore: 72,
        briefCompliance: false,
        issues: [
          {
            issue: "Central dome height slightly understated",
            severity: "critical",
            affectedComponent: "central_dome",
            visualEvidence: "Front elevation shows low dome-to-body ratio",
            recommendedCorrection: "Raise central dome height by ~12%",
            confidence: 0.88,
            geometricallyVerifiable: true,
          },
        ],
      })
      .mockResolvedValueOnce({
        summary: "Proportions and axial symmetry are balanced across all views.",
        overallScore: 91,
        briefCompliance: true,
        issues: [],
      });

    const result = await runAutonomousVisualRefinementLoop(scene, {
      maxIterations: 5,
      renderViews: async (_s, views) => makeFakeViews(views),
      invokeVisionCritique,
    });

    expect(result.inspectionPerformed).toBe(true);
    expect(result.stopReason).toBe("converged");
    expect(result.iterationsCompleted).toBe(2);
    expect(result.history[0]?.modifiedComponents).toEqual(["central_dome"]);
    expect(result.history[0]?.preservedComponents).toBe(spec.components.length - 1);

    const updatedDomeH = result.finalScene.bespokeScene!.components.find((c) => c.id === "central_dome")!.dimensions.height;
    const updatedPlinthH = result.finalScene.bespokeScene!.components.find((c) => c.id === "red_plinth")!.dimensions.height;
    expect(updatedDomeH).toBeGreaterThan(originalDomeH);
    expect(updatedPlinthH).toBe(originalPlinthH);
  });

  it("enforces the hard maximum of 5 refinement iterations", async () => {
    const spec = buildBespokeSceneSpec("Sculptural twisting tower");
    const scene = bespokeToSharedScene(spec, validateBespokeScene(spec));

    let callCount = 0;
    const result = await runAutonomousVisualRefinementLoop(scene, {
      maxIterations: 12, // should clamp to 5
      renderViews: async (_s, views) => makeFakeViews(views),
      invokeVisionCritique: async () => {
        callCount++;
        return {
          summary: `Iteration ${callCount} still refining`,
          overallScore: 50 + callCount * 5,
          briefCompliance: false,
          issues: [
            {
              issue: "Crown taper refinement",
              severity: "critical",
              affectedComponent: "crown_spire",
              visualEvidence: "Perspective view",
              recommendedCorrection: "Raise height slightly",
              confidence: 0.7,
              geometricallyVerifiable: true,
            },
          ],
        };
      },
    });

    expect(result.iterationsCompleted).toBe(5);
    expect(result.stopReason).toBe("budget-exhausted");
    expect(callCount).toBe(5);
  });

  it("supports AI-generated custom BespokeSceneSpec not from a template and renders inline LibreChat HTML", async () => {
    const customAiSpec = {
      schemaVersion: "1.0",
      id: "custom-floating-amphitheatre",
      title: "Floating Lotus Amphitheatre",
      typology: "pavilion",
      prompt: "Design a floating lotus amphitheatre over a circular lagoon",
      symmetryExpected: true,
      bounds: { widthM: 80, depthM: 80, heightM: 20 },
      environment: { defaultLighting: "dawn", groundColor: "#1f3d4f", hasWater: true },
      cameras: {
        front: { position: [0, 18, 68], target: [0, 4, 0] },
        side: { position: [68, 18, 0], target: [0, 4, 0] },
        aerial: { position: [40, 52, 48], target: [0, 2, 0] },
        perspective: { position: [46, 20, 58], target: [0, 4, 0] },
      },
      materials: [
        { id: "lagoon", kind: "water", color: "#1d6d8c", roughness: 0.1, metalness: 0.5, opacity: 0.85, transparent: true },
        { id: "petal_stone", kind: "marble", color: "#f4ede4", roughness: 0.35, metalness: 0.06, opacity: 1, transparent: false },
      ],
      components: [
        { id: "lagoon_disc", label: "Circular Lagoon", category: "water", primitive: "cylinder", materialId: "lagoon", position: [0, 0, 0], rotationY: 0, dimensions: { width: 64, height: 0.3, depth: 64, radiusTop: 32, radiusBottom: 32 } },
        { id: "stage_core", label: "Floating Stage", category: "plinth", primitive: "cylinder", materialId: "petal_stone", position: [0, 0.3, 0], rotationY: 0, dimensions: { width: 22, height: 1.4, depth: 22, radiusTop: 11, radiusBottom: 11 } },
        { id: "lotus_canopy", label: "Acoustic Dome Canopy", category: "dome", primitive: "dome", materialId: "petal_stone", position: [0, 1.7, 0], rotationY: 0, dimensions: { width: 24, height: 12, depth: 24, radiusBottom: 12 } },
      ],
      designNotes: ["Custom AI-authored lotus amphitheatre with circular lagoon and dome canopy."],
    };

    const res = await generateAiBespokeSceneSpec("Design a floating lotus amphitheatre", {
      invokeAiBespoke: async () => customAiSpec,
    });
    expect(res.decisionSource).toBe("ai");
    expect(res.validation.valid).toBe(true);
    expect(res.spec.id).toBe("custom-floating-amphitheatre");

    const block = buildInlineBespokeLibreChatArtifactBlock({
      artifactId: "custom-lotus-1",
      spec: res.spec,
    });
    expect(block).toContain(':::artifact{identifier="custom-lotus-1" type="text/html"');
    expect(block).toContain("Floating Lotus Amphitheatre");
    expect(block).toContain("Dawn");
    expect(block).toContain("Moonlight");
    expect(block).toContain("Rotate");

    // Invalid AI output falls back deterministically
    const fallback = await generateAiBespokeSceneSpec("Build a Taj Mahal monument", {
      invokeAiBespoke: async () => ({ invalid: true }),
    });
    expect(fallback.decisionSource).toBe("deterministic-fallback");
    expect(fallback.validation.valid).toBe(true);
  });

  it("enforces cumulative job budget across refinement iterations and preserves prior spend on resume", async () => {
    const spec = buildBespokeSceneSpec("Taj Mahal monument");
    const scene = bespokeToSharedScene(spec, validateBespokeScene(spec));
    const invokeVisionCritique = vi.fn().mockResolvedValue({
      summary: "Needs minor dome height tweak",
      overallScore: 70,
      briefCompliance: false,
      issues: [
        {
          issue: "Dome low",
          severity: "critical",
          affectedComponent: "central_dome",
          visualEvidence: "Front view",
          recommendedCorrection: "Raise height",
          confidence: 0.9,
          geometricallyVerifiable: true,
        },
      ],
    });

    const result = await runAutonomousVisualRefinementLoop(scene, {
      maxIterations: 5,
      maxJobCostUsd: 0.05,
      initialSpentCostUsd: 0.02,
      estimateNextIterationCostUsd: () => 0.02,
      lastIterationCostUsd: () => 0.02,
      renderViews: async (_s, views) => makeFakeViews(views),
      invokeVisionCritique,
    });

    // Spent 0.02 initial + 0.02 iter1 = 0.04; iter2 est 0.02 -> 0.06 > 0.05 -> blocked BEFORE calling vision
    expect(invokeVisionCritique).toHaveBeenCalledTimes(1);
    expect(result.cumulativeCostUsd).toBeCloseTo(0.04, 5);
    expect(result.stopReason).toBe("budget-exhausted");
    expect(result.history[1]?.inspectionStatus).toBe("skipped");
    expect(result.history[1]?.inspectionError).toContain("Cumulative job budget exceeded");
  });

  it("routes refinement inspections through executeGuardedVisionCritique when persistentAccounting is supplied", async () => {
    const spec = buildBespokeSceneSpec("Taj Mahal monument");
    const scene = bespokeToSharedScene(spec, validateBespokeScene(spec));
    const order: string[] = [];
    const invokeVisionCritique = vi.fn(async () => {
      order.push("provider");
      return {
        summary: "Balanced proportions across all views.",
        overallScore: 93,
        briefCompliance: true,
        issues: [],
      };
    });
    const adapter = {
      reserveBudget: vi.fn(async () => {
        order.push("reserve");
        return { granted: true, reason: "reserved", requestId: "vision:job-9:iter:1", reservedTotalUsd: 0.02, confirmedTotalUsd: 0, remainingBudgetUsd: 0.03 };
      }),
      transitionStatus: vi.fn(async ({ nextStatus }: { nextStatus: string }) => {
        order.push(nextStatus);
        return { updated: true, reason: "transitioned", currentStatus: nextStatus as "executing" | "confirmed" };
      }),
    };

    // Unauthorized blocks provider execution
    const blocked = await runAutonomousVisualRefinementLoop(scene, {
      persistentAccounting: { adapter, jobId: "job-9", modelId: "google/gemini-helium", authorized: false },
      renderViews: async (_s, views) => makeFakeViews(views),
      invokeVisionCritique,
    });
    expect(blocked.inspectionPerformed).toBe(false);
    expect(invokeVisionCritique).not.toHaveBeenCalled();
    expect(adapter.reserveBudget).not.toHaveBeenCalled();

    // Authorized enforces reserve -> executing -> provider -> confirmed
    const passed = await runAutonomousVisualRefinementLoop(scene, {
      persistentAccounting: { adapter, jobId: "job-9", modelId: "google/gemini-helium", authorized: true },
      estimateNextIterationCostUsd: () => 0.02,
      lastIterationCostUsd: () => 0.015,
      renderViews: async (_s, views) => makeFakeViews(views),
      invokeVisionCritique,
    });
    expect(passed.inspectionPerformed).toBe(true);
    expect(passed.stopReason).toBe("converged");
    expect(order).toEqual(["reserve", "executing", "provider", "confirmed"]);
  });
});
