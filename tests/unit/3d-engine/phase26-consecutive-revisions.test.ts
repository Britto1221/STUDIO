import { describe, expect, it } from "vitest";
import { Geometry } from "@/lib/vision/schemas";
import { validateGeometry } from "@/lib/geometry/validate";
import { renderModelViews } from "@/lib/geometry/software-render";
import { filterRevisionsForArtifact } from "@/features/chat/revisions";

function makeBaseHouse(): Geometry {
  return Geometry.parse({
    units: "m",
    floor: [[-6, -4], [6, -4], [6, 4], [-6, 4]],
    walls: [
      { id: "w-s", a: [-6, -4], b: [6, -4], thickness: 0.3, height: 3.0 },
      { id: "w-e", a: [6, -4], b: [6, 4], thickness: 0.3, height: 3.0 },
      { id: "w-n", a: [6, 4], b: [-6, 4], thickness: 0.3, height: 3.0 },
      { id: "w-w", a: [-6, 4], b: [-6, -4], thickness: 0.3, height: 3.0 },
    ],
    openings: [],
    furniture: [],
    ceiling: true,
    roof: { kind: "flat", pitchDeg: 0 },
    materials: { floor: "#d9cdb8", walls: "#e6dfd3", ceiling: "#f5f2eb", roof: "#4a4640" },
    sceneSettings: { lightingPreset: "daylight", preferredView: "perspective" },
  });
}

describe("Phase 2.6 — Three Consecutive Modifications & Revision Immutability", () => {
  it("creates 4 immutable revisions (initial + 3 edits), validates, renders, and isolates unrelated artifacts", () => {
    const g1 = makeBaseHouse();
    const g2 = Geometry.parse({
      ...g1,
      walls: [...g1.walls, { id: "w-bed2", a: [0, -4], b: [0, 4], thickness: 0.2, height: 3.0 }],
    });
    const g3 = Geometry.parse({
      ...g2,
      roof: { kind: "gable", pitchDeg: 25 },
    });
    const g4 = Geometry.parse({
      ...g3,
      walls: g3.walls.map((w) => ({ ...w, height: 4.2 })),
    });

    for (const g of [g1, g2, g3, g4]) {
      expect(validateGeometry(g).ok).toBe(true);
      const views = renderModelViews(g, ["perspective"], { width: 160, height: 120 });
      expect(views).toHaveLength(1);
    }

    const candidates = [
      { id: "rev-4", title: "House v4", createdAt: "2026-12-24T12:04:00Z", payload: { geometry: g4, revisionMeta: { logicalArtifactId: "arch-001", revisionNumber: 4, parentRevisionId: "rev-3" } } },
      { id: "other-art", title: "Unrelated", createdAt: "2026-12-24T12:03:30Z", payload: { geometry: g1, revisionMeta: { logicalArtifactId: "arch-999", revisionNumber: 1, parentRevisionId: null } } },
      { id: "rev-3", title: "House v3", createdAt: "2026-12-24T12:03:00Z", payload: { geometry: g3, revisionMeta: { logicalArtifactId: "arch-001", revisionNumber: 3, parentRevisionId: "rev-2" } } },
      { id: "rev-2", title: "House v2", createdAt: "2026-12-24T12:02:00Z", payload: { geometry: g2, revisionMeta: { logicalArtifactId: "arch-001", revisionNumber: 2, parentRevisionId: "rev-1" } } },
      { id: "rev-1", title: "House v1", createdAt: "2026-12-24T12:01:00Z", payload: { geometry: g1, revisionMeta: { logicalArtifactId: "arch-001", revisionNumber: 1, parentRevisionId: null } } },
    ];

    const history = filterRevisionsForArtifact("rev-4", candidates[0].payload, candidates);
    expect(history.map((h) => [h.id, h.label, h.isCurrent])).toEqual([
      ["rev-4", "v4", true],
      ["rev-3", "v3", false],
      ["rev-2", "v2", false],
      ["rev-1", "v1", false],
    ]);

    // Historical payloads remain unchanged
    expect(candidates[4].payload.geometry.roof.kind).toBe("flat");
    expect(candidates[4].payload.geometry.walls[0].height).toBe(3.0);
    expect(candidates[2].payload.geometry.roof.kind).toBe("gable");
    expect(candidates[0].payload.geometry.walls[0].height).toBe(4.2);
  });
});
