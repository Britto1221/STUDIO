import { describe, expect, it } from "vitest";
import { extractLogicalArtifactId, filterRevisionsForArtifact } from "@/features/chat/revisions";

describe("Phase 2.3 — Artifact Revision Integrity", () => {
  it("isolates two separate artifacts in the same conversation and kind", () => {
    const candidates = [
      { id: "art-b", title: "Villa B", createdAt: "2026-12-24T12:00:00Z", payload: { wallHeight: 4 } },
      { id: "art-a", title: "Villa A", createdAt: "2026-12-24T11:00:00Z", payload: { wallHeight: 3 } },
    ];

    const revA = filterRevisionsForArtifact("art-a", { wallHeight: 3 }, candidates);
    expect(revA).toHaveLength(1);
    expect(revA[0].id).toBe("art-a");
    expect(revA[0].label).toBe("v1");
  });

  it("groups immutable revisions sharing logicalArtifactId in descending order", () => {
    const candidates = [
      {
        id: "rev-2",
        title: "Villa A v2",
        createdAt: "2026-12-24T12:00:00Z",
        payload: { revisionMeta: { logicalArtifactId: "logical-a", revisionNumber: 2, parentRevisionId: "rev-1" } },
      },
      {
        id: "other-art",
        title: "Unrelated",
        createdAt: "2026-12-24T11:30:00Z",
        payload: { revisionMeta: { logicalArtifactId: "logical-other", revisionNumber: 1, parentRevisionId: null } },
      },
      {
        id: "rev-1",
        title: "Villa A v1",
        createdAt: "2026-12-24T11:00:00Z",
        payload: { revisionMeta: { logicalArtifactId: "logical-a", revisionNumber: 1, parentRevisionId: null } },
      },
    ];

    expect(extractLogicalArtifactId("rev-2", candidates[0].payload)).toBe("logical-a");
    const history = filterRevisionsForArtifact("rev-2", candidates[0].payload, candidates);
    expect(history).toHaveLength(2);
    expect(history.map((h) => [h.id, h.label, h.isCurrent])).toEqual([
      ["rev-2", "v2", true],
      ["rev-1", "v1", false],
    ]);
  });
});
