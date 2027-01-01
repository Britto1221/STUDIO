import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  buildBuildingV2Group,
  executeArchitectural3DTurn,
  exportBuildingV2Glb,
  generateBuildingV2Plan,
  validateBuildingV2,
  type UniversalTypology,
} from "@/lib/universal-architecture";

const ALL_ELEVEN: Array<{ typology: UniversalTypology; prompt: string }> = [
  { typology: "residence", prompt: "Create a contemporary two-storey residence with four bedrooms and kitchen" },
  { typology: "office_tower", prompt: "Create a 12-storey office tower with podium and central core" },
  { typology: "school", prompt: "Design a G+2 brick primary school campus" },
  { typology: "hospital", prompt: "Design a 4-storey concrete hospital facility" },
  { typology: "mosque", prompt: "Generate a contemporary marble mosque with courtyard and minarets" },
  { typology: "museum", prompt: "Design a 2-storey stone contemporary museum" },
  { typology: "airport", prompt: "Generate a 2-storey steel airport terminal" },
  { typology: "stadium", prompt: "Generate an open-air sports stadium" },
  { typology: "hotel", prompt: "Design a 6-storey stone resort hotel" },
  { typology: "industrial", prompt: "Create a steel industrial warehouse" },
  { typology: "pavilion", prompt: "Design a timber architectural pavilion" },
];

describe("Architectural Geometry Engine V2 — Complete Internal Building Generation", () => {
  it.each(ALL_ELEVEN)(
    "generates validated rooms, partitions, structural grid, and circulation for $typology",
    async ({ typology, prompt }) => {
      const turn = await executeArchitectural3DTurn({
        message: prompt,
        conversationId: "00000000-0000-0000-0000-000000000202",
      });
      const v2 = generateBuildingV2Plan(turn.payload.archSpec, { includeFurniture: true });
      const validation = validateBuildingV2(v2);

      expect(v2.typology).toBe(typology);
      expect(validation.valid, validation.criticalErrors.join("; ")).toBe(true);
      expect(v2.floors.length).toBe(turn.payload.archSpec.footprint.floors);
      expect(validation.checkedRooms).toBeGreaterThan(0);
      expect(validation.checkedColumns).toBeGreaterThan(0);

      // Every multi-storey building has connected stairs
      if (v2.floorCount > 1) {
        expect(v2.stairs.length).toBe(v2.floorCount - 1);
      }

      // Build Three.js scene & verify semantic groups
      const group = buildBuildingV2Group(v2, { includeFurniture: true });
      const names = new Set<string>();
      group.traverse((n) => {
        if (n.name) names.add(n.name);
      });
      expect(names.has("v2-floor-0")).toBe(true);
      expect(names.has("v2-slab-0")).toBe(true);
      if (v2.liftCore.present) {
        expect(names.has("v2-lift-core")).toBe(true);
      }
    },
  );

  it("supports floor isolation and optional furniture toggle", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000203",
    });
    const v2 = generateBuildingV2Plan(turn.payload.archSpec, { includeFurniture: true });

    const isolated = buildBuildingV2Group(v2, { isolateFloor: 0, includeFurniture: false });
    const names = new Set<string>();
    isolated.traverse((n) => {
      if (n.name) names.add(n.name);
    });
    expect(names.has("v2-floor-0")).toBe(true);
    expect(names.has("v2-floor-1")).toBe(false);
    expect([...names].some((n) => n.startsWith("v2-furniture-"))).toBe(false);
  });

  it("detects overlapping rooms in validateBuildingV2()", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000204",
    });
    const v2 = generateBuildingV2Plan(turn.payload.archSpec);
    // Force overlap between room 0 and room 1
    v2.floors[0].rooms[1].x = v2.floors[0].rooms[0].x;
    v2.floors[0].rooms[1].z = v2.floors[0].rooms[0].z;

    const validation = validateBuildingV2(v2);
    expect(validation.valid).toBe(false);
    expect(validation.criticalErrors.some((e) => /overlap/i.test(e))).toBe(true);
  });

  it("exports a real binary GLB with interior rooms, partitions, stairs, columns, and furniture and reloads via GLTFLoader", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence with four bedrooms",
      conversationId: "00000000-0000-0000-0000-000000000205",
    });
    const v2 = generateBuildingV2Plan(turn.payload.archSpec, { includeFurniture: true });
    const blob = await exportBuildingV2Glb(v2);
    const buffer = await blob.arrayBuffer();

    expect(blob.type).toBe("model/gltf-binary");
    const view = new DataView(buffer);
    expect(view.getUint32(0, true)).toBe(0x46546c67);
    expect(view.getUint32(4, true)).toBe(2);

    const gltf = await new GLTFLoader().parseAsync(buffer, "");
    const names = new Set<string>();
    let meshes = 0;
    gltf.scene.traverse((n) => {
      if (n.name) names.add(n.name);
      if (n instanceof THREE.Mesh) meshes++;
    });

    expect(meshes).toBeGreaterThan(20);
    expect(names.has("v2-floor-0")).toBe(true);
    expect(names.has("v2-floor-1")).toBe(true);
    expect([...names].some((n) => n.startsWith("v2-partition-"))).toBe(true);
    expect([...names].some((n) => n.startsWith("v2-column-"))).toBe(true);
    expect([...names].some((n) => n.startsWith("v2-beam-"))).toBe(true);
    expect([...names].some((n) => n.startsWith("v2-stair-"))).toBe(true);
    // Real segmented door opening (left pier + header + right pier)
    expect([...names].some((n) => n.endsWith("-left"))).toBe(true);
    expect([...names].some((n) => n.endsWith("-right"))).toBe(true);
    expect([...names].some((n) => n.endsWith("-header"))).toBe(true);
    // Complete staircase: no 12-tread cap!
    const expectedSteps = v2.stairs[0].stepCount;
    expect(expectedSteps).toBeGreaterThan(12);
    const treadCount = [...names].filter((n) => n.includes("-tread-")).length;
    expect(treadCount).toBe(expectedSteps);
  });

  it("wires buildingV2 and connectivity graph validation into live executeArchitectural3DTurn()", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Generate a two-storey residence with three bedrooms, two bathrooms, kitchen, dining room, living room and staircase",
      conversationId: "00000000-0000-0000-0000-000000000206",
    });

    expect(turn.payload.buildingV2).toBeDefined();
    expect(turn.payload.v2Validation.valid).toBe(true);
    expect(turn.payload.v2Validation.disconnectedRooms).toEqual([]);
    expect(turn.replyMarkdown).toContain("partitions");
    expect(turn.replyMarkdown).toContain("stair flight");
  });

  it("detects isolated/disconnected rooms via BFS connectivity graph", async () => {
    const turn = await executeArchitectural3DTurn({
      message: "Create a contemporary two-storey residence",
      conversationId: "00000000-0000-0000-0000-000000000207",
    });
    const v2 = turn.payload.buildingV2;
    const isolatedRoom = v2.floors[0].rooms[v2.floors[0].rooms.length - 1];
    isolatedRoom.adjacentRoomIds = [];
    for (const rm of v2.floors[0].rooms) {
      rm.adjacentRoomIds = rm.adjacentRoomIds.filter((id) => id !== isolatedRoom.id);
    }

    const validation = validateBuildingV2(v2);
    expect(validation.disconnectedRooms).toContain(isolatedRoom.id);
  });
});
