import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { buildArchitecturalModelFromAiSpec } from "@/lib/3d-engine/ai-architect";
import { buildArchitecturalBuildingGroup } from "@/lib/3d-engine/architectural-model";
import { executeArchitectural3DTurn } from "@/lib/universal-architecture";
import { exportUniversalArchSpecGlb } from "@/lib/universal-architecture/glb-exporter";

function collectNames(root: THREE.Object3D): Set<string> {
  const names = new Set<string>();
  root.traverse((o) => {
    if (o.name) names.add(o.name);
  });
  return names;
}

describe("Specialist Typology Geometry in buildArchitecturalBuildingGroup()", () => {
  it.each([
    {
      typology: "mosque",
      prompt: "Generate a contemporary marble mosque with prayer hall, courtyard and minarets.",
      expectedNames: [
        "mosque-dome-drum",
        "mosque-onion-dome",
        "mosque-dome-finial",
        "mosque-minaret-shaft-0",
        "mosque-minaret-balcony-0",
        "mosque-minaret-cap-0",
        "mosque-minaret-shaft-3",
        "mosque-courtyard-pool",
      ],
    },
    {
      typology: "stadium",
      prompt: "Generate an open-air sports stadium with seating tiers and central field.",
      expectedNames: [
        "stadium-central-field",
        "stadium-seating-tier-0",
        "stadium-seating-tier-1",
        "stadium-seating-tier-2",
        "stadium-roof-ring",
        "stadium-perimeter-column-0",
      ],
    },
    {
      typology: "airport",
      prompt: "Generate a 2-storey steel and glass airport terminal with concourse.",
      expectedNames: [
        "airport-terminal-canopy",
        "airport-concourse-column-0",
        "airport-concourse-column-4",
      ],
    },
    {
      typology: "museum",
      prompt: "Design a 2-storey stone and glass contemporary museum with galleries and atrium.",
      expectedNames: [
        "museum-cantilever-gallery",
        "museum-atrium-skylight",
        "museum-reflecting-pool",
      ],
    },
    {
      typology: "industrial",
      prompt: "Create a steel and concrete industrial warehouse with large-span production space.",
      expectedNames: [
        "industrial-roof-monitor-0",
        "industrial-roof-monitor-2",
        "industrial-loading-bay-east",
        "industrial-loading-bay-west",
      ],
    },
  ])("generates real specialist meshes and GLB round-trip for $typology", async ({ prompt, expectedNames }) => {
    const res = await executeArchitectural3DTurn({
      message: prompt,
      conversationId: "00000000-0000-0000-0000-000000000777",
    });
    const model = buildArchitecturalModelFromAiSpec(res.payload.archSpec);
    const group = buildArchitecturalBuildingGroup(model, {
      paintHex: res.payload.archSpec.materials.wallHex,
    });
    const names = collectNames(group);
    for (const expected of expectedNames) {
      expect(names.has(expected), `Missing specialist component "${expected}"`).toBe(true);
    }

    const blob = await exportUniversalArchSpecGlb(res.payload.archSpec);
    const buf = await blob.arrayBuffer();
    const gltf = await new GLTFLoader().parseAsync(buf, "");
    const loadedNames = collectNames(gltf.scene);
    for (const expected of expectedNames) {
      expect(loadedNames.has(expected), `Missing "${expected}" after GLTFLoader round-trip`).toBe(true);
    }
  });
});
