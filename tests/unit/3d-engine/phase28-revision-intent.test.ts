import { describe, expect, it } from "vitest";
import { extractLogicalArtifactId, filterRevisionsForArtifact, groupLatestLogicalArtifacts } from "@/features/chat/revisions";

describe("Phase 2.8 — Creation vs Modification Revision Identity", () => {
  it("gives two independent artifacts in the same conversation separate logicalArtifactIds", () => {
    const house = {
      id: "art-house-1",
      title: "Main House",
      createdAt: "2026-12-24T10:00:00Z",
      payload: { revisionMeta: { logicalArtifactId: "art-house-1", revisionNumber: 1, parentRevisionId: null } },
    };
    const guestHouse = {
      id: "art-guest-2",
      title: "Guest House",
      createdAt: "2026-12-24T10:05:00Z",
      payload: { revisionMeta: { logicalArtifactId: "art-guest-2", revisionNumber: 1, parentRevisionId: null } },
    };

    expect(extractLogicalArtifactId(house.id, house.payload)).toBe("art-house-1");
    expect(extractLogicalArtifactId(guestHouse.id, guestHouse.payload)).toBe("art-guest-2");

    const houseHistory = filterRevisionsForArtifact(house.id, house.payload, [guestHouse, house]);
    expect(houseHistory).toHaveLength(1);
    expect(houseHistory[0].id).toBe("art-house-1");
  });

  it("modifies target artifact without affecting a second artifact of the same kind", () => {
    const houseV1 = {
      id: "art-house-1",
      title: "Main House v1",
      createdAt: "2026-12-24T10:00:00Z",
      payload: { revisionMeta: { logicalArtifactId: "art-house-1", revisionNumber: 1, parentRevisionId: null } },
    };
    const guestHouse = {
      id: "art-guest-2",
      title: "Guest House v1",
      createdAt: "2026-12-24T10:05:00Z",
      payload: { revisionMeta: { logicalArtifactId: "art-guest-2", revisionNumber: 1, parentRevisionId: null } },
    };
    const houseV2 = {
      id: "art-house-2",
      title: "Main House v2",
      createdAt: "2026-12-24T10:10:00Z",
      payload: { revisionMeta: { logicalArtifactId: "art-house-1", revisionNumber: 2, parentRevisionId: "art-house-1" } },
    };

    const all = [houseV2, guestHouse, houseV1];
    const houseHistory = filterRevisionsForArtifact(houseV2.id, houseV2.payload, all);
    expect(houseHistory.map((h) => [h.id, h.label, h.isCurrent])).toEqual([
      ["art-house-2", "v2", true],
      ["art-house-1", "v1", false],
    ]);

    const guestHistory = filterRevisionsForArtifact(guestHouse.id, guestHouse.payload, all);
    expect(guestHistory).toHaveLength(1);
    expect(guestHistory[0].id).toBe("art-guest-2");

    const library = groupLatestLogicalArtifacts(all);
    expect(library.map((l) => [l.id, l.revisionCount])).toEqual([
      ["art-house-2", 2],
      ["art-guest-2", 1],
    ]);
  });
});
