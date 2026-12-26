import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Geometry } from "@/lib/vision/schemas";
import {
  buildArchitecturalBuildingGroup,
  deriveArchitecturalModel,
  validateArchitecturalCompleteness,
} from "@/lib/3d-engine/architectural-model";
import { ScenePlan } from "@/lib/3d-engine/scene-plan";

const villaPlan = ScenePlan.parse({
  category: "residential-architecture",
  title: "Modern Residential Building",
  summary: "Two-story modern villa with flat roof, terrace, glazing, and garden",
  environment: { lightingPreset: "daylight", backgroundHex: "#F7F6F0", groundPlane: true },
  camera: { preferredView: "perspective", focalLengthMm: 35 },
  objects: [
    {
      id: "villa-primary",
      name: "Modern Residential Building",
      category: "architecture",
      modelingStrategy: "canonical-architecture",
      dimensionsMetres: [12, 6, 8],
      position: [0, 0, 0],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      material: "warm-limestone",
      subcomponents: ["living-room", "kitchen", "terrace"],
      dependencies: [],
      grounded: true,
    },
  ],
  qualityRequirements: [],
});

describe("Architectural Presentation — Shared Model & Completeness", () => {
  it("synthesizes a complete 2-story residential model with rooms, walls, openings, stairs, and terrace", () => {
    const model = deriveArchitecturalModel(villaPlan, { paintHex: "#27352D" });
    const report = validateArchitecturalCompleteness(model);

    expect(model.floors).toBe(2);
    expect(model.dimensionsSource).toBe("conceptual");
    expect(model.rooms.length).toBeGreaterThanOrEqual(6);
    expect(model.hasStairs).toBe(true);
    expect(model.hasTerrace).toBe(true);
    expect(report.complete).toBe(true);
    expect(report.score).toBe(100);

    const group = buildArchitecturalBuildingGroup(model, { paintHex: "#27352D" });
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    expect(size.x).toBeGreaterThan(10);
    expect(size.y).toBeGreaterThan(5);
    expect(size.z).toBeGreaterThan(7);
  });

  it("rejects an incomplete bare pavilion (no exterior walls or entrance) in semantic completeness check", () => {
    const model = deriveArchitecturalModel(villaPlan);
    const bareModel = {
      ...model,
      walls: [],
      openings: [],
      rooms: [],
    };
    const report = validateArchitecturalCompleteness(bareModel);
    expect(report.complete).toBe(false);
    expect(report.missing).toContain("hasExteriorWalls");
    expect(report.missing).toContain("hasEntranceDoor");
    expect(report.missing).toContain("hasWindowsAndGlazing");
    expect(report.missing).toContain("hasValidRooms");
  });

  it("tags supplied Geometry dimensions as 'supplied' rather than 'conceptual'", () => {
    const model = deriveArchitecturalModel(villaPlan, {
      geometry: Geometry.parse({
        units: "m",
        ceiling: true,
        roof: { kind: "flat", pitchDeg: 0 },
        materials: { floor: "#d8cebe", walls: "#efece4", ceiling: "#f7f6f0", roof: "#27352d" },
        floor: [
          [0, 0],
          [10, 0],
          [10, 8],
          [0, 8],
        ],
        walls: [
          { id: "w1", a: [0, 0], b: [10, 0], height: 3, thickness: 0.2 },
          { id: "w2", a: [10, 0], b: [10, 8], height: 3, thickness: 0.2 },
          { id: "w3", a: [10, 8], b: [0, 8], height: 3, thickness: 0.2 },
          { id: "w4", a: [0, 8], b: [0, 0], height: 3, thickness: 0.2 },
        ],
        openings: [
          { id: "o1", wallId: "w1", kind: "door", offset: 5, width: 1.1, height: 2.2, sill: 0 },
          { id: "o2", wallId: "w1", kind: "window", offset: 2, width: 1.8, height: 1.5, sill: 0.9 },
          { id: "o3", wallId: "w1", kind: "window", offset: 8, width: 1.8, height: 1.5, sill: 0.9 },
        ],
        furniture: [],
        rooms: [
          { id: "r1", label: "Living Room", levelId: "L1", wallIds: ["w1", "w4"], provenance: "confirmed" },
          { id: "r2", label: "Kitchen", levelId: "L1", wallIds: ["w1", "w2"], provenance: "confirmed" },
        ],
      }),
    });

    expect(model.dimensionsSource).toBe("supplied");
    expect(model.overallDimensionsMetres).toEqual([10, 3, 8]);
    expect(model.rooms.map((r) => r.name)).toEqual(["Living Room", "Kitchen"]);
    expect(validateArchitecturalCompleteness(model).complete).toBe(true);
  });
});
