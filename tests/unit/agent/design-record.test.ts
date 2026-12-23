import { describe, expect, it } from "vitest";
import {
  createDesignRecord,
  designRecordToDraftPatch,
  parseDesignRecord,
  recordDesignDecision,
  recordDrawingObservation,
  recordInspection,
  recordRevisionCheckpoint,
  restoreDesignRevision,
  serializeDesignRecord,
  verifyRecordIntegrity,
} from "@/lib/agent";
import { inspectModel } from "@/lib/architecture/inspect";
import type { Geometry } from "@/lib/vision/schemas";

const baseGeometry = (wallHeight = 3.2, provenance: "confirmed" | "proposed" = "proposed", revision = 1): Geometry => ({
  units: "m",
  floor: [[0, 0], [10, 0], [10, 8], [0, 8]],
  walls: [
    { id: "w-1", a: [0, 0], b: [10, 0], thickness: 0.25, height: wallHeight, provenance },
    { id: "w-2", a: [10, 0], b: [10, 8], thickness: 0.25, height: wallHeight, provenance: "proposed" },
    { id: "w-3", a: [10, 8], b: [0, 8], thickness: 0.25, height: wallHeight, provenance: "proposed" },
    { id: "w-4", a: [0, 8], b: [0, 0], thickness: 0.25, height: wallHeight, provenance: "proposed" },
  ],
  openings: [
    { id: "d-1", wallId: "w-1", kind: "door", offset: 4, width: 1.2, height: 2.2, sill: 0, provenance: "proposed" },
  ],
  furniture: [],
  ceiling: true,
  roof: { kind: "flat", pitchDeg: 0, provenance: "proposed" },
  materials: { floor: "#d8d2c6", walls: "#ebe6dc", ceiling: "#f4f1ea", roof: "#4c535c" },
  revision,
});

describe("persistent architectural design record", () => {
  it("serializes, parses, and detects tampering via integrity digest", () => {
    let record = createDesignRecord({
      userId: "user-1",
      projectId: "proj-1",
      conversationId: "conv-1",
      brief: "Contemporary tropical 3-bedroom residence on a 300 m² plot with courtyard.",
      drawingReferences: [{ id: "ref-1", name: "site-plan.png", mime: "image/png", sourceIndex: 0, role: "geometry" }],
    });
    expect(verifyRecordIntegrity(record)).toBe(true);

    const json = serializeDesignRecord(record);
    const parsed = parseDesignRecord(json, { userId: "user-1", projectId: "proj-1", conversationId: "conv-1" });
    expect(parsed.ok).toBe(true);

    // Cross-user and cross-project isolation
    expect(parseDesignRecord(json, { userId: "user-2", projectId: "proj-1" }).ok).toBe(false);
    expect(parseDesignRecord(json, { userId: "user-1", projectId: "proj-other" }).ok).toBe(false);

    // Tampered record rejected
    const tampered = JSON.parse(json) as typeof record;
    tampered.brief = "Injected brief";
    expect(parseDesignRecord(tampered).ok).toBe(false);
    expect(verifyRecordIntegrity(tampered)).toBe(false);

    record = recordDesignDecision(record, {
      stage: "design",
      actor: "ai",
      title: "Central shaded courtyard",
      explanation: "Organize bedrooms around a planted court for street privacy.",
      source: "brief:privacy",
      status: "accepted",
      affectedElementIds: ["w-1"],
      evidence: [{ kind: "requirement", refId: "req-brief-1", summary: "Courtyard and street privacy requested." }],
    });
    const draft = designRecordToDraftPatch(record);
    expect(draft.workflow?.completed).toContain("Central shaded courtyard");
    expect(draft.imageReferences?.[0]?.id).toBe("ref-1");
  });

  it("keeps drawing observations strictly separate from AI design decisions", () => {
    let record = createDesignRecord({
      userId: "user-1",
      projectId: null,
      conversationId: "conv-1",
      brief: "Review plan dimensions.",
    });
    record = recordDrawingObservation(record, {
      sourceRefId: "ref-1",
      view: "plan",
      label: "Overall plot width",
      value: "12.0",
      unit: "m",
      confidence: "high",
      status: "observed",
      competingReadings: [],
      elementIds: ["w-1"],
    });
    record = recordDesignDecision(record, {
      stage: "design",
      actor: "ai",
      title: "Set street setback",
      explanation: "Provide 3 m setback as an assumed starting buffer.",
      source: "assumption:setback",
      status: "proposed",
      affectedElementIds: ["w-1"],
      evidence: [{ kind: "observation", refId: record.observations[0].id, summary: "Based on observed 12 m width." }],
    });

    expect(record.observations).toHaveLength(1);
    expect(record.decisions).toHaveLength(1);
    expect(record.observations[0].status).toBe("observed");
    expect(record.decisions[0].actor).toBe("ai");
    expect(record.decisions[0].evidence[0].kind).toBe("observation");
    expect(record.decisions[0].sceneRevision).toBe(0);
  });

  it("deduplicates inspection findings per revision and marks resolved findings when absent later", () => {
    let record = createDesignRecord({
      userId: "user-1",
      projectId: null,
      conversationId: "conv-1",
      brief: "Check inspection lifecycle.",
    });
    const model = baseGeometry(3.2, "proposed", 1);
    const report = inspectModel(model);
    record = recordInspection(record, report, 1);
    const countAfterFirst = record.findings.length;
    record = recordInspection(record, report, 1);
    expect(record.findings.length).toBe(countAfterFirst);

    record = recordInspection(record, { ...report, findings: [] }, 2);
    expect(record.findings.every((f) => f.resolvedAtRevision === 2)).toBe(true);
  });

  it("restores earlier revision snapshots safely while preserving confirmed elements", () => {
    let record = createDesignRecord({
      userId: "user-1",
      projectId: "proj-1",
      conversationId: "conv-1",
      brief: "Undo and restoration test.",
    });
    const rev1 = baseGeometry(3.0, "proposed", 1);
    record = recordRevisionCheckpoint(record, {
      geometry: rev1,
      stage: "construct",
      actor: "deterministic",
      summary: "Initial model",
      includeSnapshot: true,
    });
    const rev2 = baseGeometry(3.6, "proposed", 2);
    record = recordRevisionCheckpoint(record, {
      geometry: rev2,
      stage: "improve",
      actor: "ai",
      summary: "Raised walls to 3.6 m",
      includeSnapshot: true,
    });

    const restored = restoreDesignRevision(record, rev2, 1);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.geometry.revision).toBe(3);
      expect(restored.geometry.walls[0].height).toBe(3.0);
      expect(restored.record.revisions.map((r) => r.revision)).toEqual([1, 2, 3]);
    }

    // Confirmed element added in rev2 must block rollback that drops it without explicit removal list.
    const rev2Confirmed: Geometry = {
      ...rev2,
      walls: [...rev2.walls, { id: "w-confirmed", a: [5, 0], b: [5, 8], thickness: 0.2, height: 3.6, provenance: "confirmed" }],
    };
    const blocked = restoreDesignRevision(record, rev2Confirmed, 1);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.lost).toContain("w-confirmed");
    }
  });
});
