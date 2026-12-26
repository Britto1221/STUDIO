# STUDIO — Controlled Wall Extraction Implementation Report

**Final Decision:** `WALL EXTRACTION IMPROVED — INTEGRATION BLOCKED`  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Staged Files:** `0` | **Unstaged Modified:** `9` (`+2` over baseline `7`: `opencv-structural.ts`, `structural-plan.ts`) | **Untracked:** `2176` (`-uall`, new: `wall-extraction.ts`, `wall-extraction.test.ts`, reports, and overlays)  
**AI API Spending:** `$0.00` (offline deterministic OpenCV / pure TypeScript implementation only)

---

## 1. Executive Summary

Stages A and B of the controlled wall extraction implementation were completed in Studio's existing image-processing pipeline (`src/lib/image-processing/`), and all 14 targeted Vitest assertions, TypeScript (`tsc --noEmit`), and ESLint pass cleanly after the final edit.

- **Stage A (Text, dimension, furniture, and stair-tread suppression):** Implemented `filterWallConnectedComponents()` and `filterWallCandidatesStageA()` in [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts). Suppresses disconnected text glyphs/digits, short free-standing furniture strokes, perimeter sheet borders, tight stair-tread clusters (`>= 4` parallel rungs), and low ink-support lines while preserving orthogonal and angled structural walls (`45°` kitchen bay in `complex-house`, diagonal wing in `ramsey-house`), confidence tiers, and `verified` vs `inferred` provenance.
- **Stage B (Wall-junction graph & snapping):** Implemented `buildWallJunctionGraphStageB()` in [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts). Merges paired double-line / collinear segments into single edges with estimated wall thickness, computes deterministic `L`, `T`, `cross`, and `endpoint` junctions, snaps small endpoint gaps (`corner_merge`, `t_junction_snap`), and explicitly rejects ambiguous multi-target snaps (`rejectedAmbiguous`).
- **Stage C Gating Verdict (Blocked):** Empirical overlay inspection across the three real floor-plan fixtures confirms that although Stage A rejected 25.8%–43.0% of raw Hough segments (100% of synthetic text glyphs), connected non-wall line work—specifically interior furniture strokes attached to walls (`complex-house` Eat-in Kitchen island counters and Family armchairs), dashed/solid ceiling coffer lines (`tower-house`), and inner sheet drawing borders/stamps (`ramsey-house`)—still remains in `stageB.walls`. Automatically piping `stageB.walls` into canonical 3D `buildingFromSketch()` reconstruction would convert furniture and border strokes into structural 3D walls. Therefore, **Stage C automatic 3D integration is NOT performed**, and the existing `StructuralEvidence.lines` (`<= 30`) contract and production 3D routing remain untouched (`wallGraph` and `wallFilterMetrics` are exposed additively on `StructuralEvidence`).

---

## 2. Architecture & Code Changes

| File | Status | Role | Link |
|---|---|---|---|
| `src/lib/image-processing/wall-extraction.ts` | New (untracked) | Stage A component & candidate filtering + Stage B junction graph, snapping, ambiguity rejection | [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts) |
| `src/lib/image-processing/structural-plan.ts` | Modified (unstaged) | Adds optional `wallGraph?: WallGraphResult` and `wallFilterMetrics?: StageAResult["metrics"]` to `StructuralEvidence` | [structural-plan.ts](file:///c:/prompt-enhancer/src/lib/image-processing/structural-plan.ts) |
| `src/lib/image-processing/opencv-structural.ts` | Modified (unstaged) | Calls Stage A + Stage B on `"straight_lines"` + `"line_art"`, populates additive `evidence.wallGraph` / `evidence.wallFilterMetrics`, and preserves existing `.slice(0, 30)` cap on `evidence.lines` | [opencv-structural.ts](file:///c:/prompt-enhancer/src/lib/image-processing/opencv-structural.ts) |
| `tests/unit/eval/wall-extraction.test.ts` | New (untracked) | Stage A & B unit tests, ambiguity & determinism checks, `processOpenCV()` regression check, and 4-fixture overlay/metric generator | [wall-extraction.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-extraction.test.ts) |

### Preserved Constraints
- `validateGeometry()` was not weakened.
- `StructuralEvidence.lines` remains capped at `<= 30` elements (verified by `tests/unit/eval/wall-opening-stair-feasibility.test.ts`).
- `processOpenCV()` input buffer immutability preserved (`tests/unit/visual/structural.test.ts`).
- Zero new AI providers, zero MCP, zero live/paid AI calls, zero edits to `buildingFromSketch()` or `buildSketchModel()`, and zero Git commits/staging/pushes.

---

## 3. Quantitative Fixture Results (Stage A + Stage B)

All metrics recorded in [metrics.json](file:///c:/prompt-enhancer/test-results/wall-extraction-implementation/metrics.json) from `tests/unit/eval/wall-extraction.test.ts`:

| Fixture | Dimensions | Raw `HoughLinesP` | Stage A Rejected | Retained | Merged Wall Edges | High-Conf Walls | Junctions (`L`/`T`/`cross`) | Dangling Ends | Snaps Applied | Ambiguous Rejected | `validateGeometry()` Errors |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `complex-house.jpg` | `842x569` | 455 | 190 (41.8%) | 265 | 61 | 46 | 41 | 66 | 49 | 5 | 0 |
| `tower-house.jpg` | `1415x1493` | 697 | 300 (43.0%) | 397 | 124 | 121 | 103 | 95 | 157 | 14 | 0 |
| `ramsey-house.png` | `640x522` | 445 | 115 (25.8%) | 330 | 83 | 78 | 78 | 52 | 112 | 15 | 0 |
| `synthetic-residential-12x8.png` | `1536x1024` | 84 | 67 (79.8%) | 17 | 9 | 8 | 14 | 0 | 18 | 0 | 0 |

### Stage A Rejection Breakdown by Reason

| Fixture | `isolated_glyph_or_furniture` | `stair_tread_cluster` | `isolated_non_structural_stroke` | `low_wall_ink_support` | `sheet_border` | `too_short` |
|---|---:|---:|---:|---:|---:|---:|
| `complex-house.jpg` | 102 | 25 | 49 | 13 | 1 | 0 |
| `tower-house.jpg` | 60 | 35 | 167 | 37 | 1 | 0 |
| `ramsey-house.png` | 9 | 42 | 58 | 6 | 0 | 0 |
| `synthetic-residential-12x8.png` | 67 | 0 | 0 | 0 | 0 | 0 |

Note: `validationErrors === 0` indicates geometric wall-segment validity (non-NaN coordinates, positive lengths, valid floor boundary) when mapped into a synthetic `Geometry` test envelope, NOT semantic architectural correctness of every retained line (see visual inspection defects in `STUDIO-WALL-EXTRACTION-DEFECT-REGISTER.md`).

---

## 4. Visual Overlay Verification & Stage C Decision

Visual overlays (red dashed = rejected by Stage A; amber = medium/low confidence Stage B; bright blue = high-confidence verified Stage B; green dots = `L`/`T`/`cross` junctions) were generated and inspected directly:

1. **`synthetic-12x8-stage-a-b-overlay.png`:** All 67 text/dimension segments suppressed cleanly; 9 clean wall edges remain with 14 `L`/`T` junctions, 0 dangling endpoints, and 0 false positives. Stage A+B meets ideal criteria on clean CAD drawings without dense furniture/frames.
2. **`complex-house-stage-a-b-overlay.png`:** Stair treads, isolated text labels (`Dining`, `Master Bedroom`, `WC`, `Laundry`), and perimeter sheet edge removed while preserving the angled kitchen bay walls and exterior/interior wall grid. **Blocker:** U-shaped Eat-in Kitchen island/counter edges, Family room armchairs, and bath fixtures connected to walls remain retained as high/medium wall edges, with 66 dangling endpoints.
3. **`tower-house-stage-a-b-overlay.png`:** 300 noise/stair/glyph strokes removed, circular tower perimeter segments preserved. **Blocker:** Dashed ceiling coffer beams inside Living/Kitchen and diagonal stair/railing strokes remain promoted to high-confidence edges (`121/124`), producing 14 ambiguous snap rejections and 95 dangling endpoints.
4. **`ramsey-house-stage-a-b-overlay.png`:** Small stair runs (42 strokes) and isolated text removed. **Blocker:** Inner rectangular drawing title/border frames and multi-view sheet divider geometry pass Stage A as paired/long straight lines (78 high-confidence edges across a dual-plan sheet with 52 dangling ends and 15 ambiguous rejections).

**Decision:** **`WALL EXTRACTION IMPROVED — INTEGRATION BLOCKED`**  
Automatic canonical Stage C conversion is withheld until a future wall-fill / stroke-continuity & sheet-frame/furniture classifier separates genuine structural walls from attached cabinetry/furniture, dashed ceiling annotations, and inset sheet borders.

---

## 5. Verification Summary

| Check | Scope | Result |
|---|---|---|
| `npx vitest run tests/unit/eval/wall-extraction.test.ts tests/unit/visual/structural.test.ts tests/unit/eval/wall-opening-stair-feasibility.test.ts tests/unit/eval/semantic-geometric-investigation.test.ts tests/unit/vision/real-floor-plans.test.ts --maxWorkers=1` | 5 files, 14 tests | **Passed (14/14)**, `EXIT_VITEST=0` |
| `npx tsc --noEmit` | Full repository TypeScript check | **Passed**, `EXIT_TSC=0` |
| `npx eslint src/lib/image-processing/wall-extraction.ts src/lib/image-processing/opencv-structural.ts src/lib/image-processing/structural-plan.ts tests/unit/eval/wall-extraction.test.ts` | All changed & added code/tests | **Passed**, `EXIT_LINT=0` |
