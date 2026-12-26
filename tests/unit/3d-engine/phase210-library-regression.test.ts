import { describe, expect, it } from "vitest";
import { groupLatestLogicalArtifacts } from "@/features/chat/revisions";

describe("Phase 2.10 — Artifact Library & Legacy Metadata Regression", () => {
  it("groups multiple multi-revision artifacts and preserves legacy rows without revisionMeta", () => {
    const rows = [
      { id: "a-v3", title: "Villa A v3", payload: { revisionMeta: { logicalArtifactId: "a", revisionNumber: 3, parentRevisionId: "a-v2" } } },
      { id: "legacy-1", title: "Legacy House 1", payload: { wallHeight: 3.0 } },
      { id: "b-v2", title: "Guest B v2", payload: { revisionMeta: { logicalArtifactId: "b", revisionNumber: 2, parentRevisionId: "b-v1" } } },
      { id: "a-v2", title: "Villa A v2", payload: { revisionMeta: { logicalArtifactId: "a", revisionNumber: 2, parentRevisionId: "a-v1" } } },
      { id: "legacy-2", title: "Legacy House 2", payload: { wallHeight: 3.5 } },
      { id: "b-v1", title: "Guest B v1", payload: { revisionMeta: { logicalArtifactId: "b", revisionNumber: 1, parentRevisionId: null } } },
      { id: "a-v1", title: "Villa A v1", payload: { revisionMeta: { logicalArtifactId: "a", revisionNumber: 1, parentRevisionId: null } } },
    ];

    const grouped = groupLatestLogicalArtifacts(rows);
    expect(grouped.map((g) => [g.id, g.revisionCount])).toEqual([
      ["a-v3", 3],
      ["legacy-1", 1],
      ["b-v2", 2],
      ["legacy-2", 1],
    ]);
  });
});
