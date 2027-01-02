import { describe, expect, it } from "vitest";
import { Geometry } from "@/lib/vision/schemas";
import { canonicalGeometryFromArchSpec } from "@/lib/universal-architecture/to-canonical-geometry";
import { executeArchitectural3DTurn } from "@/lib/universal-architecture/chat-3d-service";

describe("canonical geometry compilation from universal-architecture specs", () => {
  it("persists schema-valid geometry with real rooms, storey-aware walls, and hosted openings", async () => {
    const res = await executeArchitectural3DTurn({
      message: "Create a two-storey residential house with a living room, dining room, kitchen, two bedrooms, and a bathroom.",
      conversationId: "00000000-0000-0000-0000-000000000101",
    });

    const geometry = res.payload.geometry;
    expect(Geometry.safeParse(geometry).success).toBe(true);
    expect(geometry.levels?.length).toBe(res.payload.archSpec.footprint.floors);
    expect(geometry.walls.length).toBeGreaterThan(0);
    expect(geometry.rooms?.length).toBeGreaterThan(0);
    expect(geometry.openings.length).toBeGreaterThan(0);

    const wallIds = new Set(geometry.walls.map((wall) => wall.id));
    const wallsById = new Map(geometry.walls.map((wall) => [wall.id, wall]));
    for (const opening of geometry.openings) {
      expect(wallIds.has(opening.wallId)).toBe(true);
      const host = wallsById.get(opening.wallId)!;
      const length = Math.hypot(host.b[0] - host.a[0], host.b[1] - host.a[1]);
      expect(opening.offset).toBeGreaterThanOrEqual(0);
      expect(opening.offset + opening.width).toBeLessThanOrEqual(length + 0.05);
      expect(opening.sill).toBeGreaterThanOrEqual(0);
      expect(opening.height).toBeGreaterThan(0);
    }

    // Every room on the ground floor references walls from its own storey and has a valid level id.
    const levelIds = new Set((geometry.levels ?? []).map((level) => level.id));
    for (const room of geometry.rooms ?? []) {
      expect(levelIds.has(room.levelId)).toBe(true);
      expect(room.outline?.length).toBe(4);
      for (const wallId of room.wallIds) expect(wallIds.has(wallId)).toBe(true);
    }
  });

  it("represents high-rise towers without clamping storeys (40F office tower)", async () => {
    const res = await executeArchitectural3DTurn({
      message: "Generate a 40-storey contemporary office tower with a podium, central core, repeated floor plates and crown.",
      conversationId: "00000000-0000-0000-0000-000000000102",
    });

    const geometry = canonicalGeometryFromArchSpec(res.payload.archSpec);
    expect(geometry.levels).toHaveLength(40);
    expect(geometry.levels?.[0].base).toBe(0);
    expect(geometry.levels?.[39].base).toBeGreaterThan(100);
    expect(geometry.footprints).toHaveLength(40);
    expect(Geometry.safeParse(geometry).success).toBe(true);
  });

  it("builds the spatial program from the explicitly requested room list", async () => {
    const res = await executeArchitectural3DTurn({
      message: "Create a two-storey residential house with a living room, dining room, kitchen, two bedrooms, and two bathrooms.",
      conversationId: "00000000-0000-0000-0000-000000000104",
    });

    const programNames = res.payload.universalSpec.spatialProgram.map((space) => space.name);
    expect(programNames).toEqual([
      "Living Room",
      "Dining Room",
      "Kitchen",
      "Bedroom 1",
      "Bedroom 2",
      "Bathroom 1",
      "Bathroom 2",
    ]);
    expect(res.payload.archSpec.rooms).toHaveLength(7);
    expect(res.payload.archSpec.footprint.floors).toBe(2);

    const geometry = res.payload.geometry;
    const labels = (geometry.rooms ?? []).map((room) => room.label.toLowerCase());
    expect(labels.filter((label) => label.includes("bedroom"))).toHaveLength(2);
    expect(labels.filter((label) => label.includes("bathroom"))).toHaveLength(2);
    expect(labels.some((label) => label.includes("living"))).toBe(true);
    expect(labels.some((label) => label.includes("dining"))).toBe(true);
    expect(labels.some((label) => label.includes("kitchen"))).toBe(true);
    expect(Geometry.safeParse(geometry).success).toBe(true);
  });

  it("keeps specialist pack spaces when no room list is stated", async () => {
    const res = await executeArchitectural3DTurn({
      message: "Design a contemporary two-storey residential house on a narrow plot.",
      conversationId: "00000000-0000-0000-0000-000000000105",
    });
    const programNames = res.payload.universalSpec.spatialProgram.map((space) => space.name);
    expect(programNames).toContain("Living & Dining");
    expect(programNames).toContain("Kitchen");
  });

  it("is deterministic for the same spec", async () => {
    const res = await executeArchitectural3DTurn({
      message: "Design a 2-storey contemporary museum with galleries and atrium.",
      conversationId: "00000000-0000-0000-0000-000000000103",
    });
    const a = canonicalGeometryFromArchSpec(res.payload.archSpec);
    const b = canonicalGeometryFromArchSpec(res.payload.archSpec);
    expect(a).toEqual(b);
  });
});
