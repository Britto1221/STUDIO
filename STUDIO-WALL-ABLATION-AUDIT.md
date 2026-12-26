# STUDIO — Wall Extraction Stage A/B Controlled Ablation Audit

**Final Decision:** `STAGE A/B REQUIRES TARGETED CORRECTIONS`  
**Audit Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Production `src/` Changes:** None (`0` — investigation-only ablation)  
**AI API Spend:** `$0.00` (offline deterministic evaluation only)

---

## 1. Executive Summary

A 15-experiment controlled ablation (`EXP-01` through `EXP-14`) across all four documented fixtures (`synthetic-residential-12x8.png`, `complex-house.jpg`, `tower-house.jpg`, `ramsey-house.png`) isolated the exact cause of the Stage A/B F1 regressions reported in the accuracy audit (`complex-house` `0.691 -> 0.557`; `ramsey-house` `0.539 -> 0.470`):

1. **Verified Finding — Stage A (`EXP-06`) did NOT cause the F1 regression; it improved F1 on ALL 4 fixtures:**
   - `synthetic-12x8`: `0.337 -> 1.000` (`+0.663`)
   - `complex-house`: `0.691 -> 0.818` (`+0.127`, precision `0.558 -> 0.776`)
   - `tower-house`: `0.377 -> 0.410` (`+0.033`, precision `0.238 -> 0.282`)
   - `ramsey-house`: `0.539 -> 0.556` (`+0.017`, precision `0.386 -> 0.416`)
2. **Verified Finding — Stage B's greedy `B1` (`buildWallJunctionGraphStageB` collinear + `<= mergePerpTol` double-line merging) caused the regression:**
   - Switching from `EXP-06` (Stage A only) to `EXP-10` (Stage A + `B1` merge, **before** any endpoint snapping) dropped `complex-house` F1 from **`0.818` to `0.557`** (Recall `0.864 -> 0.682`, Precision `0.776 -> 0.471`) and `ramsey-house` F1 from **`0.556` to `0.474`** (Recall `0.842 -> 0.789`, Precision `0.416 -> 0.338`).
   - By contrast, `EXP-08` (collinear-only `|avgPerp| <= 2px`) preserved `complex-house` F1 at `0.771` (`Recall=0.864`) and `EXP-09` (endpoint snapping without `B1` merge) preserved `complex-house` F1 at `0.806` (`Recall=0.864`, `Junction Recall=0.917`) and `ramsey-house` F1 at `0.553` (`Recall=0.842`).

---

## 2. Methodology & Exact Operation Mapping

From direct inspection of [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts), Stage A and Stage B execute in this exact order:

- **Stage A (`filterWallCandidatesStageA`):**
  - `A1` (`useTextDimFilter`): `filterWallConnectedComponents(lineArt)` (strips disconnected islands `< max(10, minDim*0.055)` span & `< max(24, total*0.00045)` px) + `too_short` (`lenPx < max(18, minDim*0.035)`) + `inkSupport < 0.42` (`isolated_glyph_or_furniture` / `low_wall_ink_support`).
  - `A2` (`useBorderFilter`): `isSheetBorderSegment()` (outer `1.8%–3.5%` raster perimeter).
  - `A3` (`useStairFilter`): `stair_tread_cluster` (`>= 4` parallel equal-length rungs `<= 0.28*minDim` with `>= 65%` overlap).
  - `A4` (`useUnpairedFurnitureFilter`): `pairedGap` (`minWallGap..maxWallGap`, `>= 45%` overlap) + rejects unpaired segments `< max(24, minDim*0.10)` as `isolated_non_structural_stroke`.
- **Stage B (`buildWallJunctionGraphStageB`):**
  - `B1` (`mergeMode`): Length-sorted greedy merge of candidates within `3.5°`, `|avgPerp| <= mergePerpTol` (`clamp(5..20, 0.018*minDim)`), and longitudinal gap `<= tolerancePx` (`clamp(6..28, 0.022*minDim)`), shifting host centerline by `avgPerp / 2` when `|avgPerp| > 2`.
  - `B2` (`useCornerSnap`): Endpoint clustering within `tolerancePx` (`corner_merge`), rejecting ambiguous multi-target corners (`|d2 - d1| < 0.35*tolerancePx`).
  - `B3` (`useTSnap`): Degree-1 endpoint projection onto crossing walls (`0.04 < t < 0.96`, `0.5 < dist <= tolerancePx`, `t_junction_snap`).
  - `B4` (`buildJunctions`): Coincident endpoint & T-attachment grouping into `L`, `T`, `cross`, `endpoint`.

All 15 experiments (`EXP-01`–`EXP-14`) were executed in [wall-ablation-audit.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-ablation-audit.test.ts) using the exact reference walls and uncertain-box exclusions from `wall-geometry-accuracy-audit.test.ts`. `EXP-12` was asserted to match production `filterWallCandidatesStageA` + `buildWallJunctionGraphStageB` identically on wall, junction, and snap counts.

---

## 3. Experiment Matrix & Per-Fixture Metrics

| ID | Configuration | `synthetic-12x8` (P / R / F1) | `complex-house` (P / R / F1) | `tower-house` (P / R / F1) | `ramsey-house` (P / R / F1) |
|---|---|---:|---:|---:|---:|
| `EXP-01` | Raw Hough baseline | 0.202 / 1.000 / **0.337** | 0.558 / 0.909 / **0.691** | 0.238 / 0.917 / **0.377** | 0.386 / 0.895 / **0.539** |
| `EXP-02` | Stage A: Text/dim component & ink only | 1.000 / 1.000 / **1.000** | 0.658 / 0.909 / **0.764** | 0.248 / 0.917 / **0.391** | 0.391 / 0.895 / **0.544** |
| `EXP-03` | Stage A: Unpaired-stroke filter only | 0.210 / 1.000 / **0.347** | 0.636 / 0.864 / **0.733** | 0.273 / 0.833 / **0.411** | 0.410 / 0.842 / **0.552** |
| `EXP-04` | Stage A: Sheet border filter only | 0.202 / 1.000 / **0.337** | 0.557 / 0.909 / **0.691** | 0.238 / 0.917 / **0.377** | 0.386 / 0.895 / **0.539** |
| `EXP-05` | Stage A: Stair-tread filter only | 0.202 / 1.000 / **0.337** | 0.564 / 0.909 / **0.696** | 0.224 / 0.917 / **0.360** | 0.394 / 0.895 / **0.547** |
| `EXP-06` | **All Stage A filters combined (no Stage B)** | **1.000 / 1.000 / 1.000** | **0.776 / 0.864 / 0.818** | **0.282 / 0.750 / 0.410** | **0.416 / 0.842 / 0.556** |
| `EXP-07` | Stage A + Double-line merge only | 1.000 / 1.000 / **1.000** | 0.633 / 0.773 / **0.696** | 0.323 / 0.750 / **0.451** | 0.376 / 0.842 / **0.520** |
| `EXP-08` | Stage A + Collinear merge only | 1.000 / 1.000 / **1.000** | 0.696 / 0.864 / **0.771** | 0.289 / 0.750 / **0.417** | 0.406 / 0.789 / **0.536** |
| `EXP-09` | Stage A + Endpoint snapping only | 1.000 / 1.000 / **1.000** | 0.756 / 0.864 / **0.806** | 0.264 / 0.750 / **0.391** | 0.412 / 0.842 / **0.553** |
| `EXP-10` | Stage A + Full `B1` merge (no snap) | 1.000 / 1.000 / **1.000** | 0.471 / 0.682 / **0.557** | 0.302 / 0.750 / **0.431** | 0.338 / 0.789 / **0.474** |
| `EXP-11a` | Stage A + Full `B1` + Corner snap only | 1.000 / 1.000 / **1.000** | 0.471 / 0.682 / **0.557** | 0.281 / 0.750 / **0.409** | 0.353 / 0.789 / **0.488** |
| `EXP-11b` | Stage A + Full `B1` + T-junction snap only | 1.000 / 1.000 / **1.000** | 0.471 / 0.682 / **0.557** | 0.295 / 0.750 / **0.423** | 0.353 / 0.737 / **0.477** |
| `EXP-12` | **Full existing Stage A + Stage B** | **1.000 / 1.000 / 1.000** | **0.471 / 0.682 / 0.557** | **0.295 / 0.750 / 0.423** | **0.358 / 0.684 / 0.470** |
| `EXP-13` | Interaction: Raw Hough + Full Stage B | 0.529 / 1.000 / **0.692** | 0.292 / 0.773 / **0.424** | 0.181 / 0.917 / **0.303** | 0.284 / 0.737 / **0.410** |
| `EXP-14` | Interaction: Stage A w/o `A4` + Full Stage B | 1.000 / 1.000 / **1.000** | 0.330 / 0.727 / **0.454** | 0.205 / 0.833 / **0.329** | 0.297 / 0.737 / **0.423** |

---

## 4. Operation-by-Operation, Regression & Interaction Findings

### Verified Operation Effects
- **`A1` (`EXP-02`, Text/dim component + ink support):** Consistently improves precision and F1 on **all 4 fixtures** (`+0.663`, `+0.073`, `+0.014`, `+0.005`) with **zero recall loss** (`Recall` identical to `EXP-01` on all 4!).
- **`A4` (`EXP-03` & `EXP-14`, Unpaired-stroke filter):** Improves precision on all 4 fixtures (`+0.008` to `+0.078`), with a moderate recall cost (`-0.045` to `-0.084`). Removing `A4` before Stage B (`EXP-14`) worsens F1 on all 3 real plans (`0.557 -> 0.454`, `0.423 -> 0.329`, `0.470 -> 0.423`), proving `A4` is net-beneficial.
- **`A2` (`EXP-04`, Sheet border filter):** Nearly zero impact on `ramsey-house` (`0` FPs removed out of `56` border lines) because HABS inset borders sit `> 3%` inside raster margins.
- **`A3` (`EXP-05`, Stair-tread cluster):** Improves `complex-house` (`+0.005`) and `ramsey-house` (`+0.008`), slightly hurts `tower-house` (`-0.017`) where 16 TP segments near thick/stepped walls were clustered as treads.
- **`B1` (`EXP-10` vs `EXP-06`, Greedy collinear + double-line merge):** **Primary cause of F1 & Recall regression** on `complex-house` and `ramsey-house`. Two mechanisms:
  1. **Over-merging across L/T junctions & parallel shifting:** From [fn-root-cause-traces.json](file:///c:/prompt-enhancer/test-results/wall-ablation-audit/fn-root-cause-traces.json), `cx-bay-top` (`9` retained Stage A segments → `0` matched in Stage B), `cx-kit-liv` (`8 → 0`), `cx-kit-hall` (`2 → 0`), `rm-2f-left` (`6 → 0`), and `rm-2f-right` (`4 → 0`) were all retained by Stage A and **lost/over-extended in `B1`**. Additionally, `cx-left` (`19` retained segments) was shifted `20 px` inward onto kitchen cabinetry (`wall-edge-2`).
  2. **Asymmetric TP vs FP compression:** `B1` compresses dense genuine wall segments `~8:1` (`191 -> 24` on `complex-house`, `123 -> 24` on `ramsey-house`), while unmerged FPs (counters, sofas, coffers, inset borders) only compress `~2–4:1` (`55 -> 27`, `173 -> 43`), collapsing segment-level precision.
- **`B2`/`B3` (`EXP-09`, `EXP-11a`, `EXP-11b`, Snapping):** `EXP-09` achieves high Junction Recall (`0.917` complex, `0.750` ramsey, `1.000` synthetic) without `B1`'s recall damage. Note that on `ramsey-house`, `B3` (`t_junction_snap` in `EXP-11b`/`EXP-12`) dropped recall `0.789 -> 0.684` by pulling `rm-1f-kit-s` / short wall segments.

### Likely Explanations vs Unresolved Hypotheses
- **Likely Explanation:** Combining collinear gap-bridging (`<= tolerancePx`) with perpendicular double-line shifting (`<= mergePerpTol`) in a single greedy pass allows any longer wall/furniture/border segment to absorb and extend adjacent walls across orthogonal junctions.
- **Unresolved Hypothesis:** Whether separating `B1` into (1) bounded wall-fill double-line pairing **only** and (2) junction-aware collinear merging (never merging past a perpendicular crossing wall) restores `EXP-06` recall (`0.864`) while preserving clean centerline count.

---

## 5. Recommended Next Engineering Step

1. **Preserve** Stage A (`A1`, `A4`, and `A3` with wall-thickness guard) and Stage B's ambiguity-guarded `B2`/`B3` snapping.
2. **Do targeted corrections** (when authorized) on:
   - Splitting `B1` so double-line pairing never shifts an exterior wall onto cabinetry (`<= maxWallGap` guided by dark-wall-fill density) and collinear merging stops at perpendicular T/L junctions.
   - Adding inset-border rectangle detection (`A2`) and ceiling-coffer dash-gap filtering (`tower-house`) before Stage B so FPs don't dominate after centerline compression.
