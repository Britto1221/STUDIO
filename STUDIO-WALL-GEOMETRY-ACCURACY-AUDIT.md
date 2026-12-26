# STUDIO — Wall Geometry Accuracy & Reconstruction Readiness Audit

**Final Engineering Decision:** `WALL GRAPH IMPROVED BUT GEOMETRY EVIDENCE INSUFFICIENT`  
**Audit Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Production `src/` Changes Made During Audit:** None (`0` — read-only investigation)  
**AI API Spend:** `$0.00` (offline deterministic evaluation only)

---

## 1. Baseline & Implementation Inspected

- **Files audited:**
  - [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts) (Stage A candidate/component filtering + Stage B junction graph/snapping)
  - [structural-plan.ts](file:///c:/prompt-enhancer/src/lib/image-processing/structural-plan.ts) (additive `wallGraph` and `wallFilterMetrics` on `StructuralEvidence`)
  - [opencv-structural.ts](file:///c:/prompt-enhancer/src/lib/image-processing/opencv-structural.ts) (`processOpenCV()` wiring)
  - [wall-extraction.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-extraction.test.ts)
- **Consumer & compatibility audit:**
  - Every `src/` consumer of `StructuralEvidence` / `processOpenCV` (`prepare-panel.tsx`, `structural.ts`, `structural.worker.ts`, `gemini/vision.ts`, `requests.ts`) remains compatible with the additive `wallGraph` and `wallFilterMetrics` fields.
  - `evidence.lines` remains capped at `<= 30` segments (verified by `wall-opening-stair-feasibility.test.ts`).
  - **Behavioral difference noted:** When `roles` includes `"straight_lines"`, `processOpenCV()` now runs `adaptiveThreshold` + `morphologyEx` internally even if `"line_art"` is omitted (without emitting a `"line_art"` output asset), and `evidence.lines` now surfaces up to 30 Stage B merged walls instead of raw longest `HoughLinesP` segments (falling back to raw `allLines.slice(0, 30)` if `stageB.walls` is empty).

---

## 2. Independent Evaluation Methodology & Manual Reference Annotation

To avoid using Stage A/B's own confidence labels as ground truth, independent **Manual Reference Wall Segments**, **Reference Junctions**, and **Uncertain Regions** were annotated in pixel coordinates from high-resolution visual inspection of each source image (`complex-house.jpg`, `tower-house.jpg`, `ramsey-house.png` + `ramsey-house.gif`, and `synthetic-residential-12x8.png`) inside [wall-geometry-accuracy-audit.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-geometry-accuracy-audit.test.ts):

- **Reference Matching Rule:** A detected segment matches a Reference Wall (`TP`) if its orientation differs by `<= 14°`, its midpoint lies within `tolPx` (`12 px` for `synthetic-12x8`/`ramsey-house`, `14 px` for `complex-house`, `26 px` for `tower-house`), at least one endpoint lies within `1.4 * tolPx`, and projected interval overlap exceeds `5%`.
- **Uncertain Region Exclusion:** Segments falling inside explicitly marked ambiguous boxes (e.g., staircase enclosures, fireplace chimney jogs, curved semicircular stair bay, porch steps, door schedule tables, scale bars) are **excluded from scored precision/recall** and reported separately.
- **Reference Coverage (`Recall`):** A Reference Wall counts as recalled if merged TP coverage spans `>= 45%` of its length (also reported as continuous `Length Recall` so duplicate segments cannot inflate recall).
- **Visual Verification:** Every fixture's reference overlay + TP/FP/FN/Uncertain/Junction/Dangling classification was written to `test-results/wall-geometry-accuracy-audit/*-accuracy-audit-overlay.png` and visually inspected against the source drawings.

---

## 3. Quantitative Comparison: Raw `HoughLinesP` Baseline vs Stage A/B

From [audit-metrics.json](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/audit-metrics.json):

| Fixture | Pipeline | Scored (TP / FP) | Excluded (Uncertain) | Precision | Recall (Refs) | F1 | FP Rate | FN Rate | Length Recall |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `synthetic-12x8` | Raw Hough | 17 / 67 | 0 | 0.202 | 1.000 (9/9) | 0.337 | 0.798 | 0.000 | 0.991 |
| `synthetic-12x8` | **Stage A/B** | **9 / 0** | **0** | **1.000** | **1.000 (9/9)** | **1.000** | **0.000** | **0.000** | **0.999** |
| `complex-house` | Raw Hough | 236 / 187 | 32 | 0.558 | 0.909 (20/22) | 0.691 | 0.442 | 0.091 | 0.967 |
| `complex-house` | **Stage A/B** | **24 / 27** | **10** | **0.471** | **0.682 (15/22)** | **0.557** | **0.529** | **0.318** | **0.798** |
| `tower-house` | Raw Hough | 138 / 443 | 116 | 0.238 | 0.917 (11/12) | 0.377 | 0.762 | 0.083 | 0.767 |
| `tower-house` | **Stage A/B** | **28 / 67** | **29** | **0.295** | **0.750 (9/12)** | **0.423** | **0.705** | **0.250** | **0.682** |
| `ramsey-house` | Raw Hough | 142 / 226 | 77 | 0.386 | 0.895 (17/19) | 0.539 | 0.614 | 0.105 | 0.897 |
| `ramsey-house` | **Stage A/B** | **24 / 43** | **16** | **0.358** | **0.684 (13/19)** | **0.470** | **0.642** | **0.316** | **0.729** |

### Key Analytical Finding
Reducing total candidate count (`455 -> 61`, `697 -> 124`, `445 -> 83`) **did not** produce high-precision wall networks on the three real floor plans:
- On `complex-house` and `ramsey-house`, **F1 actually decreased** (`0.691 -> 0.557` and `0.539 -> 0.470`) because Stage A pruned many short genuine hatched/window-broken wall segments (dropping Recall from `~0.90` to `~0.68`) while retaining long/paired non-structural lines (furniture, borders, dimension lines).
- Only `synthetic-12x8` (clean CAD lines with no furniture, no coffers, no inner borders) achieved `1.000` precision and recall.

---

## 4. False-Positive & False-Negative Analysis

### False-Positive Breakdown (Stage A/B)

| Fixture | Total FP | Furniture Attached / Interior | Ceiling Coffer Beams | Stair Contamination | Sheet Borders / Dividers | Door Swings / Text | Duplicate / Spurious Parallel (incl. Dimension Chains) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `synthetic-12x8` | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `complex-house` | 27 | **15** | 0 | 0 | 0 | **6** | **6** |
| `tower-house` | 67 | 0 | **43** | **3** | 0 | 0 | **21** |
| `ramsey-house` | 43 | 0 | 0 | **7** | **6** | 0 | **30** |

1. **Furniture touching walls (`complex-house`):** `filterWallConnectedComponents()` only removes small disconnected ink islands (`< maxArea`). Because kitchen counters and built-in cabinetry touch the perimeter wall, they belong to the same connected component. Worse, in `complex-house`, the Kitchen counter front edge (`x=54`) paired with the left wall (`x=34`) and pulled the merged edge `20 px` inward—turning the **real left outer wall (`cx-left`) into a False Negative** while turning the merged segment into a **False Positive**! Free-standing island counters, sofas, dining tables, and armchairs also paired as parallel lines.
2. **Ceiling coffer beams (`tower-house`):** Long dashed/double-line coffer grids in Library, Drawing Room, and Dining Room span across rooms and connect into wall faces, producing **43 FPs** promoted to high confidence.
3. **Stair contamination (`tower-house`, `ramsey-house`):** Longer stringers, diagonal/radial treads, and stair-well edges outside the `>= 4` tight-rung filter enter Stage B (`3` in `tower-house`, `7` in `ramsey-house`).
4. **Sheet borders & dimension chains (`ramsey-house`):** The HABS outer drawing border (`x=61..621`, `y=30..487`) sits inside the raster margins (`> 3%` inset), bypassing Stage A's outer sheet-border filter (`0` rejected) and becoming the 6 longest edges (including a duplicate bottom border). Long exterior dimension lines parallel to walls add to the 30 parallel FPs.
5. **False Negatives (`complex-house`: 7/22, `tower-house`: 3/12, `ramsey-house`: 6/19):** Angled bay walls broken by windows (`complex-house`), thick masonry walls broken by wide window bays (`tower-house`), and hatched exterior walls obscured by dimension chains (`ramsey-house`) lose short segments in Stage A's non-structural stroke filter.

---

## 5. Junction, Endpoint Snapping & Dangling Endpoint Accuracy

| Fixture | Multi-Junctions (`L`/`T`/`cross`) | Genuine Junctions | False Junctions (w/ FP) | Uncertain Junctions | Junction Precision | Junction Recall | Snaps (TP / FP Walls) | Ambiguous Rejected |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `synthetic-12x8` | 14 | 14 | 0 | 0 | **1.000** | **1.000** | 18 (18 / 0) | 0 |
| `complex-house` | 41 | 17 | 13 | 11 | **0.567** | **0.625** | 49 (30 / 19) | 5 |
| `tower-house` | 103 | 17 | 63 | 23 | **0.212** | **0.286** | 157 (39 / 118) | 14 |
| `ramsey-house` | 78 | 16 | 51 | 11 | **0.239** | **0.375** | 112 (36 / 76) | 15 |

### Dangling Endpoint Classification

| Fixture | Total Dangling | Non-Structural FP Fragment | Missing Connection (near Ref Junction) | Legitimate Wall Termination (Openings) | Detection Failure (Mid-Wall) | Ambiguous / Uncertain |
|---|---:|---:|---:|---:|---:|---:|
| `synthetic-12x8` | 0 | 0 | 0 | 0 | 0 | 0 |
| `complex-house` | **66** | 46 (69.7%) | 10 (15.2%) | 5 (7.6%) | 1 (1.5%) | 4 (6.1%) |
| `tower-house` | **95** | 55 (57.9%) | 9 (9.5%) | 8 (8.4%) | 0 (0.0%) | 23 (24.2%) |
| `ramsey-house` | **52** | 31 (59.6%) | 9 (17.3%) | 1 (1.9%) | 1 (1.9%) | 10 (19.2%) |

The majority of dangling endpoints (`57.9%–69.7%`) are caused by non-structural false-positive fragments rather than real architectural terminations.

---

## 6. Geometry Representation & Canonical Readiness Assessment

### What Stage B Actually Outputs
Stage B outputs a **2D normalized wall-centerline network** (`SnappedWallEdge[]` with `from -> to` + `WallJunction[]`), **NOT** closed wall polygons, **NOT** wall boundary pairs, and **NOT** an opening-aware architectural model.

### Readiness Answers (for `Geometry` / `validateGeometry()` / `buildingFromSketch()`)
1. **Can it represent a complete wall network?** Only on clean synthetic plans (`synthetic-12x8`: 9/9 walls, 14/14 junctions). On real plans, 25%–32% of reference walls are missed and 53%–70% of retained edges are false positives.
2. **Does it provide sufficient info for valid wall polygons?** **No.** Centerlines lack mitered/trimmed corner boundary intersections, and `buildingFromSketch` / `Geometry` expects calibrated real-world meters (`units: "m" | "mm" | "ft"`) plus `floor`, `ceiling`, `roof`, and `materials`.
3. **Is wall thickness measured or assumed?** **Partially measured, unreliable on real plans.** `thicknessPx` is `null` on unpaired single edges (`wall-edge-8` in `synthetic-12x8`) and spans `2.6–19.2 px` on `complex-house` (reflecting hatch lines or furniture pairing as often as true wall thickness).
4. **Can wall intersections be resolved without inventing geometry?** Not when `53%–79%` of multi-junctions on real plans involve FP lines (`63/103` in `tower-house`, `51/78` in `ramsey-house`) and `9–10` genuine corners per plan remain `missing_connection` dangling ends.
5. **Can geometry pass `validateGeometry()`?** Trivial segment conversion passes segment-level checks (`0` errors in Stage A/B test), but produces invalid/hallucinated buildings semantically because furniture, coffers, and sheet borders become 3D walls.
6. **What source evidence is missing?**
   - Wall-fill / double-line hatch-region classification (to distinguish structural walls from attached counters, dashed ceiling coffers, dimension chains, and inset sheet borders).
   - Calibrated scale (`px -> m`), story/sheet separation (for multi-plan sheets like `ramsey-house`), and explicit opening/stair semantics.

---

## 7. Final Recommendation

**Decision:** **`WALL GRAPH IMPROVED BUT GEOMETRY EVIDENCE INSUFFICIENT`**

Do **not** proceed to Stage C canonical 3D integration. Keep Stage A/B isolated in `evidence.wallGraph` / `evidence.wallFilterMetrics`. Before revisiting Stage C, address the smallest remaining blocker: **wall-fill/stroke classification to separate structural walls from attached furniture, ceiling coffers, dimension chains, and inset sheet borders** without pruning genuine hatched/window-broken wall segments.
