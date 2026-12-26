import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { applyReview, toLayoutReading } from "@/lib/gemini/layout";
import { withRecognition } from "@/lib/gemini/vision";
import { buildingFromSketch } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";
import { planLayout } from "@/lib/vision/layout";
import { Analysis } from "@/lib/vision/schemas";
import { buildSketchModel } from "@/lib/vision/sketch-model";

let pngBase64 = "";

beforeAll(async () => {
  const buf = await sharp({
    create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  }).png().toBuffer();
  pngBase64 = buf.toString("base64");
});

function makeBaseAnalysis(extraElements: Analysis["elements"] = []): Analysis {
  return Analysis.parse({
    imageKind: "floor_plan",
    drawingType: "Floor plan",
    recommendedMode: "render_floor_plan",
    designIntent: "Reconstruct visible rooms.",
    requestedChanges: [],
    elements: extraElements,
    relationships: [],
    scale: { present: false, note: "" },
    visibleDimensions: [],
    uncertainDimensions: [],
    missingInformation: [],
    conflicts: [],
    questions: [],
    preparation: [],
    visualisationRequirements: [],
    limitations: [],
    ignoredInstructions: [],
  });
}

const COMPLETE_WIRE = {
  walls: [
    { from: { x: 100, y: 100 }, to: { x: 900, y: 100 }, curved: false, via: null, outer: true, role: "exterior", thicknessPx: 12, confidence: "high", provenance: "observed" },
    { from: { x: 900, y: 100 }, to: { x: 900, y: 900 }, curved: false, via: null, outer: true, role: "exterior", thicknessPx: 12, confidence: "high", provenance: "observed" },
    { from: { x: 900, y: 900 }, to: { x: 100, y: 900 }, curved: false, via: null, outer: true, role: "exterior", thicknessPx: 12, confidence: "high", provenance: "observed" },
    { from: { x: 100, y: 900 }, to: { x: 100, y: 100 }, curved: false, via: null, outer: true, role: "exterior", thicknessPx: 12, confidence: "high", provenance: "observed" },
  ],
  ovals: [],
  labels: [{ text: "Studio", written: { x: 500, y: 500 }, arrow: false, names: { x: 500, y: 500 } }],
  openings: [{ kind: "door", at: { x: 500, y: 900 }, from: { x: 460, y: 900 }, to: { x: 540, y: 900 }, swing: "in", confidence: "high", provenance: "observed" }],
  stairs: [],
  excludedZones: [{ kind: "kitchen_counter", region: { x: 150, y: 150, w: 120, h: 220 }, confidence: "high", provenance: "observed" }],
};

describe("AI-First Phase 2 — Bounded Review Integration & Safety", () => {
  it("does not trigger review when initial layout is complete with zero wall-topology issues", async () => {
    const layoutMock = vi.fn().mockResolvedValueOnce(COMPLETE_WIRE);
    const passMock = vi.fn();
    const res = await withRecognition(
      makeBaseAnalysis(),
      [{ mime: "image/png", data: pngBase64 }],
      { layout: layoutMock, pass: passMock },
      { duplicates: [] },
    );

    expect(layoutMock).toHaveBeenCalledTimes(1);
    expect(passMock).not.toHaveBeenCalled();
    expect(res.layouts).toHaveLength(1);
    expect(res.layouts![0].rooms).toHaveLength(1);
    expect(res.limitations.some((l) => l.includes("reviewed:"))).toBe(false);
  });

  it("triggers exactly one review on open_end, applies missing partition, and constructs valid canonical geometry", async () => {
    const openEndWire = {
      ...COMPLETE_WIRE,
      walls: [
        ...COMPLETE_WIRE.walls,
        // Dangling partition stopping short of bottom wall -> open_end!
        { from: { x: 500, y: 100 }, to: { x: 500, y: 650 }, curved: false, via: null, outer: false, role: "partition", confidence: "medium", provenance: "observed" },
      ],
      labels: [
        { text: "Kitchen", written: { x: 300, y: 500 }, arrow: false, names: { x: 300, y: 500 } },
        { text: "Living", written: { x: 700, y: 500 }, arrow: false, names: { x: 700, y: 500 } },
      ],
    };
    const reviewResponse = {
      missingWalls: [{ from: { x: 500, y: 650 }, to: { x: 500, y: 900 }, curved: false, via: null, confidence: "high", provenance: "observed" }],
      missingOvals: [],
      extraWalls: [],
    };
    const layoutMock = vi.fn()
      .mockResolvedValueOnce(openEndWire)
      .mockResolvedValueOnce(reviewResponse);
    const passMock = vi.fn();

    const res = await withRecognition(
      makeBaseAnalysis(),
      [{ mime: "image/png", data: pngBase64 }],
      { layout: layoutMock, pass: passMock },
      { duplicates: [] },
    );

    expect(layoutMock).toHaveBeenCalledTimes(2);
    expect(passMock).not.toHaveBeenCalled();
    expect(res.layouts).toHaveLength(1);
    expect(res.layouts![0].rooms).toHaveLength(2);
    expect(res.layouts![0].excludedZones).toHaveLength(1);
    expect(res.limitations.some((l) => l.includes("reviewed: +1/-0 walls"))).toBe(true);

    const sketch = buildSketchModel(res);
    expect(sketch).not.toBeNull();
    const built = buildingFromSketch(sketch!, [1]);
    expect(built.geometry).not.toBeNull();
    expect(validateGeometry(built.geometry!).errors).toEqual([]);
  });

  it("triggers at most one review on no_rooms without recursion or fallback geometry fabrication", async () => {
    const noRoomsWire = {
      walls: [{ from: { x: 100, y: 100 }, to: { x: 900, y: 100 }, curved: false, via: null, outer: true }],
      ovals: [],
      labels: [{ text: "Hall", written: { x: 500, y: 500 }, arrow: false, names: { x: 500, y: 500 } }],
      openings: [],
      stairs: [],
    };
    const stillIncompleteReview = {
      missingWalls: [{ from: { x: 900, y: 100 }, to: { x: 900, y: 800 }, curved: false, via: null }],
      missingOvals: [],
      extraWalls: [],
    };
    const layoutMock = vi.fn()
      .mockResolvedValueOnce(noRoomsWire)
      .mockResolvedValueOnce(stillIncompleteReview);
    const passMock = vi.fn().mockRejectedValue(new Error("skip fallback"));

    const res = await withRecognition(
      makeBaseAnalysis(),
      [{ mime: "image/png", data: pngBase64 }],
      { layout: layoutMock, pass: passMock },
      { duplicates: [] },
    );

    // Strictly bounded: 1 readLayout + 1 reviewCall = 2 layout calls, never recursive!
    expect(layoutMock).toHaveBeenCalledTimes(2);
    expect(res.layouts).toBeUndefined();
    expect(res.limitations.some((l) => l.includes("reviewed: +1/-0 walls") && l.includes("enclose no spaces"))).toBe(true);
    expect(buildSketchModel(res)).toBeNull();
  });

  it("preserves initial layout when review times out, fails, returns invalid schema, or destroys existing rooms", async () => {
    const openEndWire = {
      ...COMPLETE_WIRE,
      walls: [...COMPLETE_WIRE.walls, { from: { x: 500, y: 100 }, to: { x: 500, y: 500 }, curved: false, via: null, outer: false }],
    };

    // 1. Timeout / provider failure
    const failMock = vi.fn()
      .mockResolvedValueOnce(openEndWire)
      .mockRejectedValueOnce(new Error("timeout"));
    const resFail = await withRecognition(makeBaseAnalysis(), [{ mime: "image/png", data: pngBase64 }], { layout: failMock, pass: vi.fn() }, { duplicates: [] });
    expect(failMock).toHaveBeenCalledTimes(2);
    expect(resFail.layouts![0].rooms).toHaveLength(1);
    expect(resFail.limitations.some((l) => l.includes("review failed; initial reading kept"))).toBe(true);

    // 2. Destructive review (removes all outer walls so rooms drop from 1 -> 0) -> rejected!
    const destructiveMock = vi.fn()
      .mockResolvedValueOnce(openEndWire)
      .mockResolvedValueOnce({ missingWalls: [], missingOvals: [], extraWalls: [1, 2, 3, 4] });
    const resReject = await withRecognition(makeBaseAnalysis(), [{ mime: "image/png", data: pngBase64 }], { layout: destructiveMock, pass: vi.fn() }, { duplicates: [] });
    expect(resReject.layouts![0].rooms).toHaveLength(1);
    expect(resReject.limitations.some((l) => l.includes("review rejected: revised walls enclosed no spaces; initial reading kept"))).toBe(true);
  });

  it("protects confirmed geometry, blocks excludedZone walls, and rejects invalid review schemas", () => {
    const confirmedEl: Analysis["elements"][number] = {
      id: "room-1",
      type: "space",
      label: "User Confirmed Studio",
      region: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
      attributes: [],
      dimension: { value: 12, unit: "m", source: "user" },
      evidence: "Confirmed by user.",
      confidence: "high",
      suggestedIntent: "preserve",
      provenance: "confirmed",
      imageIndex: 0,
      shape: { kind: "polygon", points: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]], center: null, radiusX: null, radiusY: null },
    };

    const reading = toLayoutReading(COMPLETE_WIRE);
    const layout = planLayout(reading, 0, 1);

    // Excluded zone wall addition is blocked; invalid provenance ("confirmed") throws
    const applied = applyReview(layout, {
      missingWalls: [{ from: { x: 180, y: 180 }, to: { x: 240, y: 300 }, curved: false, via: null }], // inside kitchen_counter excludedZone
      missingOvals: [],
      extraWalls: [],
    });
    expect(applied.added).toBe(0);
    expect(applied.reading.excludedZones).toHaveLength(1);

    expect(() => applyReview(layout, {
      missingWalls: [{ from: { x: 500, y: 100 }, to: { x: 500, y: 900 }, curved: false, via: null, provenance: "confirmed" }],
      missingOvals: [],
      extraWalls: [],
    })).toThrow();
    expect(() => applyReview(layout, {
      missingWalls: [{ from: { x: Number.NaN, y: 0 }, to: { x: 500, y: 900 }, curved: false, via: null }],
      missingOvals: [],
      extraWalls: [],
    })).toThrow();

    // Confirmed element in Analysis is never overwritten by mergeRecognised
    return withRecognition(
      makeBaseAnalysis([confirmedEl]),
      [{ mime: "image/png", data: pngBase64 }],
      { layout: vi.fn().mockResolvedValueOnce(COMPLETE_WIRE), pass: vi.fn() },
      { duplicates: [] },
    ).then((res) => {
      const keptConfirmed = res.elements.find((e) => e.id === "room-1");
      expect(keptConfirmed).toBeDefined();
      expect(keptConfirmed!.provenance).toBe("confirmed");
      expect(keptConfirmed!.label).toBe("User Confirmed Studio");
    });
  });

  it("enforces maximum ONE review call per operation across multiple plan references", async () => {
    const openEndWire = {
      ...COMPLETE_WIRE,
      walls: [...COMPLETE_WIRE.walls, { from: { x: 500, y: 100 }, to: { x: 500, y: 500 }, curved: false, via: null, outer: false }],
    };
    const fixReview = {
      missingWalls: [{ from: { x: 500, y: 500 }, to: { x: 500, y: 900 }, curved: false, via: null }],
      missingOvals: [],
      extraWalls: [],
    };
    const twoImgs = [
      { mime: "image/png" as const, data: pngBase64 },
      { mime: "image/png" as const, data: pngBase64 },
    ];
    const baseTwo = makeBaseAnalysis();
    baseTwo.sources = [
      { imageIndex: 0, view: "plan", level: "Ground", sameDrawingAs: null, sameBuildingAs: 1, evidence: "Ground" },
      { imageIndex: 1, view: "plan", level: "First", sameDrawingAs: null, sameBuildingAs: 0, evidence: "First" },
    ];
    const passMock = vi.fn().mockResolvedValue(null);

    // Case A: Both references require review -> exactly 1 review call overall (3 layout calls: read1, review1, read2)
    const bothNeedMock = vi.fn()
      .mockResolvedValueOnce(openEndWire)
      .mockResolvedValueOnce(fixReview)
      .mockResolvedValueOnce(openEndWire);
    const resBoth = await withRecognition(baseTwo, twoImgs, { layout: bothNeedMock, pass: passMock }, { duplicates: [] });
    expect(bothNeedMock).toHaveBeenCalledTimes(3);
    expect(resBoth.limitations.some((l) => l.includes("review skipped: operation review budget exhausted"))).toBe(true);

    // Case B: First requires review, second does not -> exactly 1 review call (3 layout calls)
    const firstOnlyMock = vi.fn()
      .mockResolvedValueOnce(openEndWire)
      .mockResolvedValueOnce(fixReview)
      .mockResolvedValueOnce(COMPLETE_WIRE);
    await withRecognition(baseTwo, twoImgs, { layout: firstOnlyMock, pass: passMock }, { duplicates: [] });
    expect(firstOnlyMock).toHaveBeenCalledTimes(3);

    // Case C: First does not require review, second does -> exactly 1 review call (3 layout calls: read1, read2, review2)
    const secondOnlyMock = vi.fn()
      .mockResolvedValueOnce(COMPLETE_WIRE)
      .mockResolvedValueOnce(openEndWire)
      .mockResolvedValueOnce(fixReview);
    const resSecond = await withRecognition(baseTwo, twoImgs, { layout: secondOnlyMock, pass: passMock }, { duplicates: [] });
    expect(secondOnlyMock).toHaveBeenCalledTimes(3);
    expect(resSecond.layouts![1].rooms.length).toBeGreaterThanOrEqual(1);

    // Case D: Review failure on first reference does NOT reset budget for second reference
    const failFirstMock = vi.fn()
      .mockResolvedValueOnce(openEndWire)
      .mockRejectedValueOnce(new Error("review timeout"))
      .mockResolvedValueOnce(openEndWire);
    const resFailFirst = await withRecognition(baseTwo, twoImgs, { layout: failFirstMock, pass: passMock }, { duplicates: [] });
    expect(failFirstMock).toHaveBeenCalledTimes(3);
    expect(resFailFirst.limitations.some((l) => l.includes("review failed; initial reading kept"))).toBe(true);
    expect(resFailFirst.limitations.some((l) => l.includes("review skipped: operation review budget exhausted"))).toBe(true);
  });

  it("triggers review on several_names and label_outside and resolves when missing partition/wall is supplied", async () => {
    // 1. several_names: Kitchen and Living inside one box without partition
    const severalNamesWire = {
      ...COMPLETE_WIRE,
      labels: [
        { text: "Kitchen", written: { x: 300, y: 500 }, arrow: false, names: { x: 300, y: 500 } },
        { text: "Living", written: { x: 700, y: 500 }, arrow: false, names: { x: 700, y: 500 } },
      ],
    };
    const addPartition = {
      missingWalls: [{ from: { x: 500, y: 100 }, to: { x: 500, y: 900 }, curved: false, via: null }],
      missingOvals: [],
      extraWalls: [],
    };
    const sevMock = vi.fn().mockResolvedValueOnce(severalNamesWire).mockResolvedValueOnce(addPartition);
    const resSev = await withRecognition(makeBaseAnalysis(), [{ mime: "image/png", data: pngBase64 }], { layout: sevMock, pass: vi.fn() }, { duplicates: [] });
    expect(sevMock).toHaveBeenCalledTimes(2);
    expect(resSev.layouts![0].rooms).toHaveLength(2);

    // 2. label_outside: Pantry label points outside enclosed box
    const labelOutsideWire = {
      ...COMPLETE_WIRE,
      labels: [
        { text: "Studio", written: { x: 500, y: 500 }, arrow: false, names: { x: 500, y: 500 } },
        { text: "Pantry", written: { x: 50, y: 500 }, arrow: false, names: { x: 50, y: 500 } },
      ],
    };
    const labMock = vi.fn().mockResolvedValueOnce(labelOutsideWire).mockResolvedValueOnce({ missingWalls: [], missingOvals: [], extraWalls: [] });
    await withRecognition(makeBaseAnalysis(), [{ mime: "image/png", data: pngBase64 }], { layout: labMock, pass: vi.fn() }, { duplicates: [] });
    expect(labMock).toHaveBeenCalledTimes(2);
  });
});
