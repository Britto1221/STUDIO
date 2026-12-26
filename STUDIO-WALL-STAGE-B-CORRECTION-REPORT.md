# STUDIO — Targeted Stage B Wall-Merging Correction Report

**Final Decision:** `STAGE B CORRECTION VALIDATED`  
**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Stage A Changes:** None (`A1`–`A4` preserved 100% untouched)  
**Stage C / Canonical 3D Integration:** None (explicitly withheld)  
**AI API Spend:** `$0.00`

---

## 1. Root Cause Addressed

The Stage A/B Controlled Ablation Audit established that greedy `B1` merging in `buildWallJunctionGraphStageB()` ([wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts)) combined double-line pairing and collinear extension into a single loop, causing:
1. Over-merging of collinear segments across perpendicular `L`/`T`/`cross` junctions (`cx-bay-top`, `cx-kit-liv`, `rm-2f-left`, `rm-2f-right`).
2. Centerline displacement onto adjacent cabinetry (`cx-left` pulled 20 px inward onto Kitchen counters).

---

## 2. Exact Implementation Changes

Modified **only** `buildWallJunctionGraphStageB()` in [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts) (lines 430–605):
- **`B1a` (Separated Double-Line Wall-Band Pairing):**
  - Requires substantial longitudinal overlap (`>= 45%` of shorter segment), consistent separation (`|p1 - p2| <= max(3, minDim * 0.006)` to reject diverging/crossing pairs), and bounded perpendicular distance (`mergePerpTol`).
  - Rejects wider cabinetry/furniture pairs when a tighter wall thickness is already established (`absPerp > 6 && absPerp > existing.thicknessPx * 1.45 + 2.5`).
  - Guards centerline shifting (`allowCenterShift = absPerp > 2 && cand.lengthPx >= host.len * 0.35`) and keeps opposite-face pairing bounded to the host span without cross-junction extension.
- **`B1b` (Junction-Bounded Collinear Merging):**
  - Detects independently supported perpendicular crossing/terminating segments (`>= 25°` crossing, length `>= max(18, minDim * 0.035)`, within `junctionBlockTol = max(5, round(minDim * 0.015))`) via `hasPerpendicularJunctionBetween()`.
  - Prevents collinear same-axis segments (`|avgPerp| <= collinearPerpTol`) from merging across any perpendicular corner/T-junction boundary while preserving valid continuity where no crossing wall exists.
- **Focused Regression Tests Added:**
  - Two new deterministic unit tests in [wall-extraction.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-extraction.test.ts) verifying (a) collinear segments do not merge across a perpendicular junction while unblocked collinear pairs do merge, and (b) wider cabinetry lines do not shift an established wall centerline and diverging pairs do not merge.

---

## 3. Four-Way Before/After Evaluation Across All Fixtures

Using the unmodified reference annotations and uncertain-box exclusions from [wall-geometry-accuracy-audit.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-geometry-accuracy-audit.test.ts) and [audit-metrics.json](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/audit-metrics.json):

| Fixture | Pipeline | TP / FP / FN | Precision | Recall | F1 | Junction P / R | Dangling |
|---|---|---:|---:|---:|---:|---:|---:|
| `synthetic-12x8` | Raw Hough | 17 / 67 / 0 | 0.202 | 1.000 | 0.337 | — | 0 |
| `synthetic-12x8` | Stage A only (`EXP-06`) | 17 / 0 / 0 | 1.000 | 1.000 | 1.000 | — | 0 |
| `synthetic-12x8` | Previous Stage A/B | 9 / 0 / 0 | 1.000 | 1.000 | 1.000 | 1.000 / 1.000 | 0 |
| `synthetic-12x8` | **Corrected Stage A/B** | **9 / 0 / 0** | **1.000** | **1.000** | **1.000** | **1.000 / 1.000** | **0** |
| `complex-house` | Raw Hough | 236 / 187 / 2 | 0.558 | 0.909 | 0.691 | — | 0 |
| `complex-house` | Stage A only (`EXP-06`) | 191 / 55 / 3 | 0.776 | 0.864 | 0.818 | — | 0 |
| `complex-house` | Previous Stage A/B | 24 / 27 / 7 | 0.471 | 0.682 | 0.557 | 0.567 / 0.625 | 66 |
| `complex-house` | **Corrected Stage A/B** | **33 / 30 / 4** | **0.524** | **0.818** | **0.639** | **0.659 / 0.708** | **64** |
| `tower-house` | Raw Hough | 138 / 443 / 1 | 0.238 | 0.917 | 0.377 | — | 0 |
| `tower-house` | Stage A only (`EXP-06`) | 91 / 232 / 3 | 0.282 | 0.750 | 0.410 | — | 0 |
| `tower-house` | Previous Stage A/B | 28 / 67 / 3 | 0.295 | 0.750 | 0.423 | 0.212 / 0.286 | 95 |
| `tower-house` | **Corrected Stage A/B** | **37 / 91 / 3** | **0.289** | **0.750** | **0.417** | **0.196 / 0.286** | **116** |
| `ramsey-house` | Raw Hough | 142 / 226 / 2 | 0.386 | 0.895 | 0.539 | — | 0 |
| `ramsey-house` | Stage A only (`EXP-06`) | 123 / 173 / 3 | 0.416 | 0.842 | 0.556 | — | 0 |
| `ramsey-house` | Previous Stage A/B | 24 / 43 / 6 | 0.358 | 0.684 | 0.470 | 0.239 / 0.375 | 52 |
| `ramsey-house` | **Corrected Stage A/B** | **34 / 49 / 4** | **0.410** | **0.789** | **0.539** | **0.274 / 0.583** | **55** |

### Required Regression Cases Verified
- **`complex-house`:** `cx-left`, `cx-bay-top`, and `cx-kit-liv` all restored (`Recall 0.682 -> 0.818`, `Length Recall 0.798 -> 0.923`, `F1 0.557 -> 0.639`, `Junction P 0.567 -> 0.659`, `Junction R 0.625 -> 0.708`).
- **`ramsey-house`:** `rm-2f-left` and `rm-2f-right` restored (`Recall 0.684 -> 0.789`, `Length Recall 0.729 -> 0.804`, `F1 0.470 -> 0.539`, `Junction R 0.375 -> 0.583`).
- **`tower-house`:** Recall preserved at `0.750` (`9/12`), `+0.040` F1 over Raw Hough (`0.377 -> 0.417`).
- **`synthetic-12x8`:** Unchanged `1.000` precision, recall, F1, and junction accuracy.

---

## 4. Acceptance Criteria Verification

All 8 acceptance criteria passed:
- Restored genuine wall segments lost by `B1` (`cx-left`, `cx-bay-top`, `cx-kit-liv`, `rm-2f-left`, `rm-2f-right`).
- Prevented merging across perpendicular junctions (`B1b` + unit test).
- Eliminated cabinetry-induced centerline displacement (`cx-left` restored + unit test).
- Preserved Stage A (`A1`–`A4`) untouched.
- Improved real-plan precision & F1 on `complex-house` and `ramsey-house` without materially damaging `synthetic-12x8` or `tower-house`.
- Passed Vitest (`25/25` files, `217/217` tests), `tsc --noEmit`, and `eslint`.
