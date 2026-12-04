import { describe, expect, it } from "vitest";
import {
  addItem, assignIds, iou, mapFromTile, normaliseRegion, normaliseShape, recognise, tileRects,
  type Correction, type PassRequest,
} from "@/lib/vision/recognition";

// Recorded responses below are MOCKS written to exercise the deterministic pipeline. They are not Gemini
// output and must never be presented as evidence that recognition works on a real drawing.

const SIZE = { width: 1000, height: 800 };

describe("normaliseRegion", () => {
  it("keeps a normalised region unchanged", () => {
    const log: Correction[] = [];
    const region = normaliseRegion({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, SIZE, log, "t");
    expect(region?.x).toBeCloseTo(0.1);
    expect(region?.y).toBeCloseTo(0.2);
    expect(region?.w).toBeCloseTo(0.3);
    expect(region?.h).toBeCloseTo(0.4);
    expect(log).toEqual([]);
  });

  it("rescales pixel coordinates and records the correction", () => {
    const log: Correction[] = [];
    const region = normaliseRegion({ x: 100, y: 80, w: 300, h: 160 }, SIZE, log, "t");
    expect(region?.x).toBeCloseTo(0.1);
    expect(region?.y).toBeCloseTo(0.1);
    expect(region?.w).toBeCloseTo(0.3);
    expect(log.map((c) => c.kind)).toContain("pixel_rescaled");
  });

  it("clamps a small overshoot and reports it", () => {
    const log: Correction[] = [];
    const region = normaliseRegion({ x: 0.8, y: 0.1, w: 0.22, h: 0.2 }, SIZE, log, "t");
    expect(region && region.x + region.w).toBeCloseTo(1);
    expect(log.map((c) => c.kind)).toContain("clamped");
  });

  it("rejects a region far outside the image rather than moving it", () => {
    const log: Correction[] = [];
    expect(normaliseRegion({ x: 0.9, y: 0.1, w: 0.5, h: 0.2 }, SIZE, log, "t")).toBeNull();
    expect(log.map((c) => c.kind)).toContain("rejected_region");
  });

  it("rejects degenerate and non-finite regions", () => {
    const log: Correction[] = [];
    expect(normaliseRegion({ x: 0.2, y: 0.2, w: 0, h: 0.2 }, SIZE, log, "t")).toBeNull();
    expect(normaliseRegion({ x: 0.2, y: 0.2, w: 0.002, h: 0.2 }, SIZE, log, "t")).toBeNull();
    expect(normaliseRegion({ x: Number.NaN, y: 0.2, w: 0.2, h: 0.2 }, SIZE, log, "t")).toBeNull();
    expect(log.filter((c) => c.kind === "rejected_region")).toHaveLength(3);
  });
});

describe("normaliseShape", () => {
  it("accepts a valid polygon", () => {
    const log: Correction[] = [];
    const shape = normaliseShape({ id: "a", kind: "polygon", points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: 0.1, y: 0.5 }] }, SIZE, log, "t");
    expect(shape?.kind).toBe("polygon");
    expect(shape?.points).toHaveLength(4);
    expect(log).toEqual([]);
  });

  it("rejects a self-intersecting polygon instead of repairing it", () => {
    const log: Correction[] = [];
    // Unequal lobes, so the outline has real area and the crossing is what must be caught.
    const bow = normaliseShape({ id: "bow", kind: "polygon", points: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.5 }, { x: 0.9, y: 0.1 }, { x: 0.1, y: 0.6 }] }, SIZE, log, "t");
    expect(bow).toBeNull();
    expect(log.map((c) => c.detail).join(" ")).toMatch(/crosses itself/);
  });

  it("rejects a polygon with almost no area", () => {
    const log: Correction[] = [];
    expect(normaliseShape({ id: "flat", kind: "polygon", points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.1 }, { x: 0.3, y: 0.1001 }] }, SIZE, log, "t")).toBeNull();
  });

  it("rescales pixel outlines", () => {
    const log: Correction[] = [];
    const shape = normaliseShape({ id: "p", kind: "polyline", points: [{ x: 100, y: 80 }, { x: 500, y: 80 }] }, SIZE, log, "t");
    expect(shape?.points[0]).toEqual([0.1, 0.1]);
    expect(log.map((c) => c.kind)).toContain("pixel_rescaled");
  });
});

describe("tiles", () => {
  it("covers the image with overlapping tiles", () => {
    const tiles = tileRects(2, 2, 0.25);
    expect(tiles).toHaveLength(4);
    expect(tiles[0].w).toBeCloseTo(0.625);
    expect(tiles[1].x).toBeCloseTo(0.375);
    expect(tiles[0].x + tiles[0].w).toBeGreaterThan(tiles[1].x);
    expect(Math.max(...tiles.map((t) => t.x + t.w))).toBeCloseTo(1);
  });

  it("maps a tile-local region to whole-image coordinates", () => {
    const mapped = mapFromTile({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.4, y: 0.2, w: 0.6, h: 0.4 });
    expect(mapped).toEqual({ x: 0.7, y: 0.4, w: 0.3, h: 0.2 });
  });
});

describe("items", () => {
  it("keeps repeated classrooms as separate items with unique ids", () => {
    const items: Parameters<typeof addItem>[0] = [];
    const log: Correction[] = [];
    const base = { labelSource: "written" as const, level: null, source: "inventory" as const, tile: null, shape: null, kind: "classroom" as const, label: "Classroom" };
    addItem(items, { ...base, region: { x: 0.1, y: 0.1, w: 0.1, h: 0.1 } }, log, "t");
    addItem(items, { ...base, region: { x: 0.6, y: 0.1, w: 0.1, h: 0.1 } }, log, "t");
    addItem(items, { ...base, region: { x: 0.6, y: 0.1, w: 0.1, h: 0.1 } }, log, "t");
    expect(items).toHaveLength(2);
    expect(assignIds(items).map((i) => i.id)).toEqual(["classroom-1", "classroom-2"]);
    expect(log.filter((c) => c.kind === "duplicate_merged")).toHaveLength(1);
  });

  it("measures overlap", () => {
    expect(iou({ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0, y: 0, w: 0.5, h: 0.5 })).toBeCloseTo(1);
    expect(iou({ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 })).toBe(0);
  });
});

describe("recognise", () => {
  const understanding = {
    typology: "primary school", referenceType: "sketch", levels: ["ground floor"],
    handwrittenAnnotations: ["Art room", "Classroom"], configuration: "central round room", curvedElements: ["art room"],
  };

  it("builds elements from inventory, coverage and outlines and records corrections", async () => {
    const requests: PassRequest["pass"][] = [];
    const run = async (request: PassRequest) => {
      requests.push(request.pass);
      if (request.pass === "understand") return understanding;
      if (request.pass === "inventory") return {
        items: [
          { label: "Classroom", kind: "classroom", labelSource: "written", level: null, region: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 } },
          { label: "Classroom", kind: "classroom", labelSource: "written", level: null, region: { x: 0.6, y: 0.1, w: 0.2, h: 0.2 } },
          { label: "Art room", kind: "art_room", labelSource: "written", level: null, region: { x: 0.35, y: 0.4, w: 0.3, h: 0.3 } },
          { label: "Stairs", kind: "stair", labelSource: "written", level: null, region: { x: 900, y: 600, w: 80, h: 60 } },
        ],
      };
      if (request.pass === "coverage") return {
        missing: [
          { label: "Staff room", kind: "staff_room", region: { x: 0.8, y: 0.5, w: 0.15, h: 0.15 }, reason: "labelled staff in the margin" },
          { label: "Art room", kind: "art_room", region: { x: 0.36, y: 0.41, w: 0.3, h: 0.3 }, reason: "duplicate of inventory" },
        ],
      };
      if (request.pass === "shapes") return {
        shapes: [
          { id: "classroom-1", kind: "polygon", points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.1 }, { x: 0.3, y: 0.3 }, { x: 0.1, y: 0.3 }] },
          { id: "art-room-1", kind: "polygon", points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.1 }, { x: 0.1, y: 0.5 }] },
        ],
      };
      // Tiles: nothing new beyond the whole-image read.
      return { items: [] };
    };
    const result = await recognise({ size: SIZE, run, maxCalls: 10, maxTiles: 0 });
    const kinds = result.elements.map((e) => e.kind);
    expect(kinds.filter((k) => k === "classroom")).toHaveLength(2);
    expect(kinds).toContain("staff_room");
    expect(kinds.filter((k) => k === "art_room")).toHaveLength(1);
    expect(result.elements.find((e) => e.kind === "stair")?.region.x).toBeCloseTo(0.9);
    expect(result.elements.find((e) => e.id === "classroom-1")?.shape?.kind).toBe("polygon");
    expect(result.elements.find((e) => e.id === "art-room-1")?.shape).toBeNull();
    expect(result.corrections.map((c) => c.kind)).toEqual(expect.arrayContaining(["pixel_rescaled", "rejected_shape", "duplicate_merged"]));
    expect(result.calls).toBe(4);
  });

  it("runs tiles only when whole-image passes leave gaps, and counts them against the budget", async () => {
    const tileRequests: (number | null)[] = [];
    const run = async (request: PassRequest) => {
      if (request.pass === "understand") return understanding;
      if (request.pass === "inventory") {
        tileRequests.push(request.tile ? 1 : null);
        return { items: request.tile ? [{ label: "Toilet block", kind: "toilet", labelSource: "written", level: null, region: { x: 0.5, y: 0.5, w: 0.3, h: 0.3 } }] : [] };
      }
      if (request.pass === "coverage") return { missing: [{ label: "Staff", kind: "staff_room", region: { x: 0.8, y: 0.1, w: 0.1, h: 0.1 }, reason: "margin" }] };
      return { shapes: [] };
    };
    const result = await recognise({ size: SIZE, run, maxCalls: 5, maxTiles: 4 });
    // understand, inventory, coverage, then tiles until the budget of 5 is spent.
    expect(result.calls).toBe(5);
    expect(tileRequests.filter((t) => t === 1)).toHaveLength(2);
    expect(result.corrections.map((c) => c.kind)).toContain("budget_stop");
    expect(result.limitations.join(" ")).toMatch(/budget/);
    expect(result.tiles).toBe(2);
  });

  it("does not spend tile calls when the whole-image passes find everything", async () => {
    let inventoryCalls = 0;
    const run = async (request: PassRequest) => {
      if (request.pass === "understand") return understanding;
      if (request.pass === "inventory") {
        inventoryCalls++;
        return { items: [
          { label: "Art room", kind: "art_room", labelSource: "written", level: null, region: { x: 0.3, y: 0.3, w: 0.4, h: 0.4 } },
          { label: "Classroom", kind: "classroom", labelSource: "written", level: null, region: { x: 0.05, y: 0.05, w: 0.2, h: 0.2 } },
        ] };
      }
      if (request.pass === "coverage") return { missing: [] };
      return { shapes: [] };
    };
    const result = await recognise({ size: SIZE, run, maxCalls: 10, maxTiles: 4 });
    expect(inventoryCalls).toBe(1);
    expect(result.tiles).toBe(0);
  });

  it("runs tiles when the handwritten labels name more rooms than the inventory lists", async () => {
    let tileCalls = 0;
    const run = async (request: PassRequest) => {
      if (request.pass === "understand") return { ...understanding, handwrittenAnnotations: ["Classroom", "Classroom", "Classroom"] };
      if (request.pass === "inventory") {
        if (request.tile) tileCalls++;
        return { items: request.tile ? [] : [{ label: "Classroom", kind: "classroom", labelSource: "written", level: null, region: { x: 0.05, y: 0.05, w: 0.2, h: 0.2 } }] };
      }
      if (request.pass === "coverage") return { missing: [] };
      return { shapes: [] };
    };
    const result = await recognise({ size: SIZE, run, maxCalls: 10, maxTiles: 2 });
    expect(tileCalls).toBe(2);
    expect(result.corrections.map((c) => c.detail).join(" ")).toMatch(/labels name more of classroom/);
  });

  it("records a failed pass, schema mismatch included, and carries on", async () => {
    const run = async (request: PassRequest) => {
      if (request.pass === "understand") throw new Error("503 high demand");
      if (request.pass === "inventory") return { items: [{ label: 5 }] };
      if (request.pass === "coverage") return { missing: [] };
      return { shapes: [] };
    };
    const result = await recognise({ size: SIZE, run, maxCalls: 10, maxTiles: 0 });
    expect(result.understanding).toBeNull();
    expect(result.elements).toEqual([]);
    expect(result.corrections.filter((c) => c.kind === "pass_failed")).toHaveLength(2);
    expect(result.limitations.join(" ")).toMatch(/could not be characterised/);
  });
});

describe("attachRecognisedElements", () => {
  it("replaces the elements and clears references to ids that no longer exist", async () => {
    const { attachRecognisedElements } = await import("@/lib/vision/recognition");
    const analysis = {
      elements: [{ id: "old-1" }],
      requestedChanges: [{ elementId: "old-1" }, { elementId: "classroom-1" }, { elementId: null }],
      visibleDimensions: [{ elementId: "old-9" }],
      uncertainDimensions: [{ elementId: "classroom-2" }],
    };
    const next = attachRecognisedElements(analysis, [{ id: "classroom-1" }, { id: "classroom-2" }]);
    expect(next.elements).toEqual([{ id: "classroom-1" }, { id: "classroom-2" }]);
    expect(next.requestedChanges.map((c) => c.elementId)).toEqual([null, "classroom-1", null]);
    expect(next.visibleDimensions.map((c) => c.elementId)).toEqual([null]);
    expect(next.uncertainDimensions.map((c) => c.elementId)).toEqual(["classroom-2"]);
  });
});
