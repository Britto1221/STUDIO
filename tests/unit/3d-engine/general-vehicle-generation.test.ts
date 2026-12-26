import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SceneManifest } from "@/lib/scene/manifest";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";
import { assembleManifestFromPlan } from "@/lib/3d-engine/pipeline";
import { evaluateSceneQuality } from "@/lib/3d-engine/quality-evaluator";
import { evaluateRenderedPng } from "@/lib/3d-engine/visual-evaluator";
import { attachAutomotiveStudioRig, renderThreeGroupToPng } from "@/lib/3d-engine/procedural-assembly";
import { buildSportsCoupeAssembly, validateVehicleAssembly } from "@/lib/3d-engine/vehicle-builder";

const VEHICLE_SCENE_PLAN = {
  category: "vehicle",
  title: "Modern Luxury Sports Coupe (Studio)",
  summary:
    "Low aerodynamic luxury sports coupe with sculpted hood, front and rear bumpers, four detailed wheels, glass cabin, headlights, taillights, side mirrors, doors, grille, and dual exhaust in a studio environment.",
  environment: {
    lightingPreset: "studio",
    backgroundHex: "#e6ebf0",
    groundPlane: true,
  },
  camera: {
    preferredView: "perspective",
    focalLengthMm: 35,
  },
  objects: [
    {
      id: "sports-coupe-body",
      name: "Sculpted Sports Coupe Body",
      category: "vehicle-body",
      modelingStrategy: "procedural-assembly",
      dimensionsMetres: [1.92, 1.28, 4.55],
      position: [0, 0, 0],
      material: "metallic-paint, glass, matte-dark",
      subcomponents: ["chassis", "hood", "roof", "cabin", "front-bumper", "rear-bumper", "doors", "mirrors", "grille"],
      grounded: true,
    },
    {
      id: "sports-coupe-wheels",
      name: "Four Alloy Wheels & Tires",
      category: "vehicle-wheels",
      modelingStrategy: "procedural-assembly",
      dimensionsMetres: [1.92, 0.68, 3.0],
      position: [0, 0, 0],
      material: "rubber, alloy-metal",
      subcomponents: ["wheel-fl", "wheel-fr", "wheel-rl", "wheel-rr"],
      grounded: true,
    },
  ],
  qualityRequirements: [
    "All four wheels grounded at y=0",
    "Visible panel divisions, headlights, taillights, and side mirrors",
    "Studio lighting and metallic paint finish",
  ],
};

describe("Phase 4 — General-Purpose 3D Vehicle Generation", () => {
  it("validates vehicle ScenePlan, builds procedural sports coupe, renders 3 views, and verifies persistence & editing", async () => {
    const plan = ScenePlan.parse(VEHICLE_SCENE_PLAN);
    const manifest = assembleManifestFromPlan(plan, "vehicle-sports-coupe");
    const quality = evaluateSceneQuality(plan, manifest);
    expect(quality.accepted).toBe(true);

    const coupe = buildSportsCoupeAssembly();
    const validation = validateVehicleAssembly(coupe);
    expect(validation.valid).toBe(true);
    expect(validation.wheelCount).toBe(4);
    expect(validation.componentCount).toBeGreaterThanOrEqual(20);

    // Verify hierarchy & material assignments
    expect(coupe.getObjectByName("main-body")).toBeDefined();
    expect(coupe.getObjectByName("wheels")).toBeDefined();
    expect(coupe.getObjectByName("details")).toBeDefined();
    const bodyMesh = coupe.getObjectByName("chassis-and-body") as THREE.Mesh;
    expect((bodyMesh.material as THREE.MeshPhysicalMaterial).metalness).toBeGreaterThan(0.8);

    // Render 3 studio views (1280x720) for Phase 4.1
    const studioScene = new THREE.Scene();
    attachAutomotiveStudioRig(studioScene);
    expect(studioScene.children.length).toBeGreaterThanOrEqual(4);

    const frontThreeQuarter = await renderThreeGroupToPng(
      coupe,
      { position: [4.1, 1.65, 4.5], target: [0, 0.55, 0] },
      { width: 1280, height: 720 },
    );
    const sideProfile = await renderThreeGroupToPng(
      coupe,
      { position: [5.6, 1.05, 0], target: [0, 0.55, 0] },
      { width: 1280, height: 720 },
    );
    const rearThreeQuarter = await renderThreeGroupToPng(
      coupe,
      { position: [-4.1, 1.65, -4.5], target: [0, 0.55, 0] },
      { width: 1280, height: 720 },
    );

    const outDir = join(process.cwd(), "test-results", "general-3d", "vehicle", "phase-4-1");
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "front-three-quarter.png"), frontThreeQuarter);
    writeFileSync(join(outDir, "side-profile.png"), sideProfile);
    writeFileSync(join(outDir, "rear-three-quarter.png"), rearThreeQuarter);

    // Material comparison render (Crimson Red)
    const crimsonCoupe = buildSportsCoupeAssembly({ paintHex: "#9b1c2c" });
    const crimsonRender = await renderThreeGroupToPng(
      crimsonCoupe,
      { position: [4.1, 1.65, 4.5], target: [0, 0.55, 0] },
      { width: 1280, height: 720 },
    );
    writeFileSync(join(outDir, "material-crimson.png"), crimsonRender);

    for (const png of [frontThreeQuarter, sideProfile, rearThreeQuarter]) {
      const stats = await evaluateRenderedPng(png);
      expect(stats.inspectedPixels).toBe(true);
      expect(stats.metrics.nonBackgroundRatio).toBeGreaterThan(0.05);
      expect(stats.metrics.colorDiversity).toBeGreaterThan(0.05);
    }

    // Persistence: save SceneManifest, reopen, verify equality
    const manifestPath = join(outDir, "vehicle-manifest.json");
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
    const reopened = SceneManifest.parse(JSON.parse(readFileSync(manifestPath, "utf-8")));
    expect(reopened).toEqual(manifest);
    expect(reopened.environment.lightingPreset).toBe("studio");

    // Editing & isolation: modify mirror-l position, verify wheel-fl unchanged
    const mirrorL = coupe.getObjectByName("mirror-l")!;
    const wheelFl = coupe.getObjectByName("wheel-fl")!;
    const origWheelPos = wheelFl.position.clone();
    mirrorL.position.y += 0.05;
    expect(wheelFl.position).toEqual(origWheelPos);
  });

  it("detects missing wheel in failure handling", () => {
    const coupe = buildSportsCoupeAssembly();
    const wheelRr = coupe.getObjectByName("wheel-rr")!;
    wheelRr.parent?.remove(wheelRr);
    const validation = validateVehicleAssembly(coupe);
    expect(validation.valid).toBe(false);
    expect(validation.wheelCount).toBe(3);
    expect(validation.issues.some((i) => i.includes("wheel-rr"))).toBe(true);
  });
});
