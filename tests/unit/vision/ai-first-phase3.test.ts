import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { runInNewContext } from "node:vm";
import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { withRecognition } from "@/lib/gemini/vision";
import { buildingFromSketch } from "@/lib/geometry/building";
import { validateGeometry } from "@/lib/geometry/validate";
import { processOpenCV } from "@/lib/image-processing/opencv-structural";
import { planLayout } from "@/lib/vision/layout";
import { elementsFromLayout } from "@/lib/vision/layout-elements";
import { LayoutReading } from "@/lib/vision/layout-schema";
import { associateWallEvidence, snapLayoutToEvidence, type SupportingWallCandidate } from "@/lib/vision/pixel-snap";
import { Analysis } from "@/lib/vision/schemas";
import { buildSketchModel } from "@/lib/vision/sketch-model";

const require = createRequire(import.meta.url);
const OUT_DIR = "test-results/ai-first-phase3";

let pngBase64 = "";

beforeAll(async () => {
  const buf = await sharp({
    create: { width: 100, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  }).png().toBuffer();
  pngBase64 = buf.toString("base64");
});

function makeReading(
  walls: LayoutReading["walls"],
  excludedZones?: LayoutReading["excludedZones"],
): LayoutReading {
  return LayoutReading.parse({
    walls,
    ovals: [],
    labels: [{ text: "Studio", at: [0.5, 0.5], target: [0.5, 0.5], arrow: false }],
    openings: [],
    stairs: [],
    ...(excludedZones ? { excludedZones } : {}),
  });
}

describe("AI-First Phase 3A/3B/3C — Association, Excluded Zones & Conservative Snapping", () => {
  it("associates parallel compatible walls and classifies mismatch, overlap, distance, ambiguity, and no_evidence", () => {
    const reading = makeReading([
      { a: [0.1, 0.2], b: [0.8, 0.2], through: null, outer: true, confidence: "high", provenance: "observed" },
      { a: [0.1, 0.8], b: [0.8, 0.8], through: null, outer: true, confidence: "high", provenance: "observed" },
    ]);

    // 1. Clean parallel match
    const matchRes = associateWallEvidence(reading, [
      { id: "cv-1", from: [0.1, 0.208], to: [0.8, 0.208], confidence: "high", thicknessPx: 8 },
    ]);
    expect(matchRes[0].outcome).toBe("matched");
    expect(matchRes[0].candidateId).toBe("cv-1");
    expect(matchRes[1].outcome).toBe("no_evidence");

    // 2. Orientation mismatch (> 6 deg) -> rejected
    const angRes = associateWallEvidence(reading, [
      { id: "cv-ang", from: [0.1, 0.15], to: [0.8, 0.28], confidence: "high" },
    ]);
    expect(angRes[0].outcome).toBe("rejected");
    expect(angRes[0].rejectionReason).toBe("orientation_mismatch");

    // 3. Insufficient overlap (< 45%) -> rejected
    const ovRes = associateWallEvidence(reading, [
      { id: "cv-ov", from: [0.65, 0.205], to: [0.95, 0.205], confidence: "high" },
    ]);
    expect(ovRes[0].outcome).toBe("rejected");
    expect(ovRes[0].rejectionReason).toBe("insufficient_overlap");

    // 4. Excessive perp distance (> 0.015) -> rejected
    const distRes = associateWallEvidence(reading, [
      { id: "cv-dist", from: [0.1, 0.24], to: [0.8, 0.24], confidence: "high" },
    ]);
    expect(distRes[0].outcome).toBe("rejected");
    expect(distRes[0].rejectionReason).toBe("excessive_perp_distance");

    // 5. Multiple competing candidates within ambiguityDeltaNorm -> ambiguous
    const ambRes = associateWallEvidence(reading, [
      { id: "cv-a", from: [0.1, 0.204], to: [0.8, 0.204], confidence: "high" },
      { id: "cv-b", from: [0.1, 0.205], to: [0.8, 0.205], confidence: "high" },
    ]);
    expect(ambRes[0].outcome).toBe("ambiguous");
    expect(ambRes[0].rejectionReason).toBe("multiple_competing_candidates");
  });

  it("protects furniture, kitchen counters, ceiling coffers, borders, and dimension chains via excludedZones", () => {
    const reading = makeReading(
      [{ a: [0.05, 0.1], b: [0.05, 0.9], through: null, outer: true, confidence: "high", provenance: "observed" }],
      [
        { kind: "kitchen_counter", region: { x: 0.055, y: 0.2, w: 0.15, h: 0.5 }, confidence: "high", provenance: "observed" },
        { kind: "furniture", region: { x: 0.3, y: 0.3, w: 0.2, h: 0.2 }, confidence: "high", provenance: "observed" },
        { kind: "ceiling_coffer", region: { x: 0.5, y: 0.1, w: 0.3, h: 0.3 }, confidence: "high", provenance: "observed" },
        { kind: "sheet_border", region: { x: 0.0, y: 0.0, w: 0.02, h: 1.0 }, confidence: "high", provenance: "observed" },
      ],
    );

    // Candidate inside kitchen_counter (0.062 -> within 0.015 of 0.05, but inside excludedZone!)
    const snapCounter = snapLayoutToEvidence(reading, [
      { id: "counter-edge", from: [0.062, 0.25], to: [0.062, 0.65], confidence: "high" },
    ]);
    expect(snapCounter.snappedCount).toBe(0);
    expect(snapCounter.associations[0].outcome).toBe("rejected");
    expect(snapCounter.associations[0].rejectionReason).toBe("excluded_zone_high_confidence");
    expect(snapCounter.reading.walls[0].a[0]).toBe(0.05);

    // Candidate crossing into sheet_border (endpoint at x=0.015) -> rejected
    const snapCross = snapLayoutToEvidence(reading, [
      { id: "border-cross", from: [0.015, 0.2], to: [0.04, 0.8], confidence: "high" },
    ]);
    expect(snapCross.snappedCount).toBe(0);

    // Low-confidence excluded zone reduces alignment confidence to low and prevents snapping
    const lowZoneReading = makeReading(
      [{ a: [0.1, 0.2], b: [0.8, 0.2], through: null, outer: true, confidence: "high", provenance: "observed" }],
      [{ kind: "dimension_chain", region: { x: 0.2, y: 0.19, w: 0.4, h: 0.03 }, confidence: "low", provenance: "inferred" }],
    );
    const lowSnap = snapLayoutToEvidence(lowZoneReading, [
      { id: "cv-near", from: [0.1, 0.207], to: [0.8, 0.207], confidence: "high" },
    ]);
    expect(lowSnap.associations[0].excludedPenalty).toBe(true);
    expect(lowSnap.associations[0].confidence).toBe("low");
    expect(lowSnap.snappedCount).toBe(0);
  });

  it("performs conservative perpendicular snapping while preserving provenance, curves, and protected walls", () => {
    const reading = makeReading([
      { a: [0.1, 0.1], b: [0.9, 0.1], through: null, outer: true, role: "exterior", confidence: "high", provenance: "observed" },
      { a: [0.1, 0.9], b: [0.9, 0.9], through: [0.5, 0.95], outer: true, confidence: "medium", provenance: "inferred" },
      { a: [0.1, 0.5], b: [0.9, 0.5], through: null, outer: false, confidence: "medium", provenance: "inferred" },
    ]);

    const res = snapLayoutToEvidence(
      reading,
      [
        { id: "cv-top", from: [0.1, 0.106], to: [0.9, 0.106], confidence: "high", thicknessPx: 10 },
        { id: "cv-curve", from: [0.1, 0.9], to: [0.9, 0.9], confidence: "high" },
        { id: "cv-prot", from: [0.1, 0.506], to: [0.9, 0.506], confidence: "high" },
      ],
      { protectedWallIndexes: new Set([2]) },
    );

    expect(res.snappedCount).toBe(1);
    expect(res.reading.walls[0].a[1]).toBeCloseTo(0.106, 5);
    expect(res.reading.walls[0].provenance).toBe("observed");
    expect(res.reading.walls[0].thicknessPx).toBe(10);
    // Curved wall untouched
    expect(res.reading.walls[1].through).toEqual([0.5, 0.95]);
    // Protected wall untouched
    expect(res.reading.walls[2].a[1]).toBe(0.5);
  });

  it("integrates safely into withRecognition without extra Gemini calls and preserves Phase 2 1-review budget", async () => {
    const base = Analysis.parse({
      imageKind: "floor_plan",
      drawingType: "Floor plan",
      recommendedMode: "render_floor_plan",
      designIntent: "Reconstruct room.",
      requestedChanges: [],
      elements: [],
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

    const wire = {
      walls: [
        { from: { x: 100, y: 100 }, to: { x: 900, y: 100 }, curved: false, via: null, outer: true, confidence: "high", provenance: "observed" },
        { from: { x: 900, y: 100 }, to: { x: 900, y: 900 }, curved: false, via: null, outer: true, confidence: "high", provenance: "observed" },
        { from: { x: 900, y: 900 }, to: { x: 100, y: 900 }, curved: false, via: null, outer: true, confidence: "high", provenance: "observed" },
        { from: { x: 100, y: 900 }, to: { x: 100, y: 100 }, curved: false, via: null, outer: true, confidence: "high", provenance: "observed" },
      ],
      ovals: [],
      labels: [{ text: "Studio", written: { x: 500, y: 500 }, arrow: false, names: { x: 500, y: 500 } }],
      openings: [],
      stairs: [],
    };
    const supportingEvidence: SupportingWallCandidate[] = [
      { id: "cv-top", from: [0.1, 0.105], to: [0.9, 0.105], confidence: "high", thicknessPx: 8 },
    ];
    const layoutMock = vi.fn().mockResolvedValueOnce(wire);
    const res = await withRecognition(
      base,
      [{ mime: "image/png", data: pngBase64 }],
      { layout: layoutMock, pass: vi.fn() },
      { duplicates: [], supportingEvidence },
    );

    expect(layoutMock).toHaveBeenCalledTimes(1); // Zero extra Gemini calls!
    expect(res.limitations.some((l) => l.includes("pixel-aligned 1 walls"))).toBe(true);
    expect(res.layouts![0].rooms).toHaveLength(1);
    const sketch = buildSketchModel(res);
    expect(sketch).not.toBeNull();
    const built = buildingFromSketch(sketch!, [1]);
    expect(validateGeometry(built.geometry!).errors).toEqual([]);
  });

  it("evaluates Phase 3 pixel alignment on all 4 documented fixtures with real Stage A/B evidence", async () => {
    mkdirSync(OUT_DIR, { recursive: true });
    const patch = require(path.resolve("src/lib/image-processing/opencv-browser-loader.cjs")) as (s: string) => string;
    const source = patch(readFileSync(require.resolve("@techstark/opencv-js"), "utf8"));
    const scope: Record<string, unknown> = { cv: undefined, importScripts() {}, atob, clearTimeout, setTimeout, console, performance };
    runInNewContext(`globalThis.self = globalThis; globalThis.location = { href: "https://example.test/worker.js" };\n${source}`, scope, { contextCodeGeneration: { strings: false, wasm: true } });
    const cv = scope.cv as Parameters<typeof processOpenCV>[0] & { then(cb: () => void): void };
    await new Promise<void>((resolve) => cv.then(() => resolve()));

    const fixtures = [
      { id: "synthetic-12x8", file: "tests/fixtures/real-floor-plans/synthetic-residential-12x8.png", box: [166, 188, 695, 568] },
      { id: "complex-house", file: "tests/fixtures/real-floor-plans/complex-house.jpg", box: [34, 128, 772, 545] },
      { id: "tower-house", file: "tests/fixtures/real-floor-plans/tower-house.jpg", box: [108, 25, 1175, 1240] },
      { id: "ramsey-house", file: "tests/fixtures/real-floor-plans/ramsey-house.png", box: [252, 290, 509, 428] },
    ] as const;

    const metrics: Record<string, unknown>[] = [];
    for (const fix of fixtures) {
      const decoded = await sharp(fix.file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const { width, height } = decoded.info;
      const rgba = new Uint8ClampedArray(decoded.data);
      const { evidence } = processOpenCV(cv, { width, height, data: rgba }, ["line_art", "edge_map", "straight_lines"]);
      const wallGraph = evidence.wallGraph!;
      const candidates: SupportingWallCandidate[] = wallGraph.walls.map((w) => ({
        id: w.id, from: w.from, to: w.to, confidence: w.confidence, thicknessPx: w.thicknessPx,
      }));

      // Simulate realistic Gemini Reading slightly shifted by +0.006 (~3-8px) from true box
      const [x0, y0, x1, y1] = fix.box;
      const nx0 = x0 / (width - 1); const ny0 = y0 / (height - 1);
      const nx1 = x1 / (width - 1); const ny1 = y1 / (height - 1);
      const drift = 0.006;
      const reading = makeReading([
        { a: [nx0, ny0 + drift], b: [nx1, ny0 + drift], through: null, outer: true, confidence: "high", provenance: "observed" },
        { a: [nx1 - drift, ny0], b: [nx1 - drift, ny1], through: null, outer: true, confidence: "high", provenance: "observed" },
        { a: [nx1, ny1 - drift], b: [nx0, ny1 - drift], through: null, outer: true, confidence: "high", provenance: "observed" },
        { a: [nx0 + drift, ny1], b: [nx0 + drift, ny0], through: null, outer: true, confidence: "high", provenance: "observed" },
      ]);
      const beforeLayout = planLayout(reading, 0, width / height);
      const snapRes = snapLayoutToEvidence(reading, candidates);
      const afterLayout = planLayout(snapRes.reading, 0, width / height);

      // Compute baseline vs snapped displacement to reference box
      const avgErr = (walls: LayoutReading["walls"]) => {
        const errs = [
          Math.abs((walls[0].a[1] + walls[0].b[1]) / 2 - ny0),
          Math.abs((walls[1].a[0] + walls[1].b[0]) / 2 - nx1),
          Math.abs((walls[2].a[1] + walls[2].b[1]) / 2 - ny1),
          Math.abs((walls[3].a[0] + walls[3].b[0]) / 2 - nx0),
        ];
        return Number((errs.reduce((s, v) => s + v, 0) / 4).toFixed(5));
      };

      const errBefore = avgErr(reading.walls);
      const errAfter = avgErr(snapRes.reading.walls);
      expect(afterLayout.rooms.length).toBeGreaterThanOrEqual(beforeLayout.rooms.length);
      expect(errAfter).toBeLessThanOrEqual(errBefore);

      const sketch = buildSketchModel(Analysis.parse({
        imageKind: "floor_plan", drawingType: "Floor plan", recommendedMode: "render_floor_plan",
        designIntent: "Eval", requestedChanges: [], elements: elementsFromLayout(afterLayout),
        relationships: [], scale: { present: false, note: "" }, visibleDimensions: [],
        uncertainDimensions: [], missingInformation: [], conflicts: [], questions: [],
        preparation: [], visualisationRequirements: [], limitations: [], ignoredInstructions: [],
        layouts: [afterLayout],
      }));
      const geom = buildingFromSketch(sketch!, [width / height]).geometry!;
      expect(validateGeometry(geom).errors).toEqual([]);

      metrics.push({
        fixtureId: fix.id,
        openCvCandidates: candidates.length,
        snappedWalls: snapRes.snappedCount,
        ambiguous: snapRes.ambiguousCount,
        rejected: snapRes.rejectedCount,
        noEvidence: snapRes.noEvidenceCount,
        meanAbsErrorNormBefore: errBefore,
        meanAbsErrorNormAfter: errAfter,
        roomsBefore: beforeLayout.rooms.length,
        roomsAfter: afterLayout.rooms.length,
        validationErrors: validateGeometry(geom).errors.length,
      });
    }

    writeFileSync(path.join(OUT_DIR, "phase3-fixture-metrics.json"), JSON.stringify(metrics, null, 2));
    expect(metrics).toHaveLength(4);
  }, 30_000);
});
