# STUDIO — Wall Extraction Stage A/B Ablation Defect Register

**Audit Date:** 2026-12-24  
**Scope:** Proven operation-level defects and regressions from `EXP-01`–`EXP-14` across all 4 documented fixtures.

---

## Defect Register

| Defect ID | Fixture(s) | Exact Affected Geometry | Root Cause (Proven vs Hypothesis) | Evidence | Severity | Confidence |
|---|---|---|---|---|---|---|
| `ABL-001` | `complex-house`, `ramsey-house` | `cx-bay-top` (`9→0`), `cx-kit-liv` (`8→0`), `cx-kit-hall` (`2→0`), `rm-2f-left` (`6→0`), `rm-2f-right` (`4→0`) | **Proven:** Stage B `B1` greedy collinear + `<= mergePerpTol` merge extends host segments across L/T junctions and absorbs shorter walls (`EXP-06` F1 `0.818` → `EXP-10` F1 `0.557`). | `fn-root-cause-traces.json`, `EXP-06-complex-house.png` vs `EXP-12-complex-house.png` | **Critical** | **High** (verified in code & trace) |
| `ABL-002` | `complex-house` | `cx-left` (`x=34`, `19` retained Stage A segments → `4` partial fragments, `wall-edge-2` at `x=54`) | **Proven:** `B1` (`avgPerp <= 12px` / `mergePerpTol`) + `A4` pairing merges/shifts left outer wall inner face with Kitchen counter front edge (`x=54`). | `EXP-12-complex-house.png` (`maxDispPx = 14px`), `fn-root-cause-traces.json` | **Critical** | **High** |
| `ABL-003` | `complex-house`, `tower-house`, `ramsey-house` | Precision drop from `EXP-06` → `EXP-10`/`EXP-12` (`0.776→0.471` complex, `0.416→0.358` ramsey) | **Proven:** `B1` compresses genuine multi-segment walls `~8:1` (`191→24`, `123→24`) while unmerged FPs compress only `~2–4:1` (`55→27`, `173→43`). | `ablation-results.json` (`EXP-06` vs `EXP-10`) | **High** | **High** |
| `ABL-004` | `ramsey-house` | `56` raw / `6` merged inset sheet border & title-block lines (`x=61..621`, `y=30..487`) | **Proven:** `A2` (`isSheetBorderSegment`) only checks outer `1.8%–3.5%` raster margins; HABS borders sit further inward (`EXP-04` removed `0` lines). | `ablation-results.json` (`EXP-04` identical to `EXP-01`), `EXP-12-ramsey-house.png` | **Critical** | **High** |
| `ABL-005` | `tower-house` | `43` ceiling coffer beam FPs in Library, Drawing Room, Dining Room (`63` false junctions) | **Proven:** `A1` (`inkSupport >= 0.42`) & `A4` (`pairedGap`) treat long dashed/double-line coffer grids connected to walls as high-confidence structural walls. | `ablation-results.json` (`EXP-12` `ceiling_coffer_beams=43`), `EXP-12-tower-house.png` | **Critical** | **High** |
| `ABL-006` | `complex-house`, `tower-house`, `ramsey-house` | `cx-bay-l45`, `tw-wc-h`, `rm-1f-v1`, `rm-1f-kit-w` (`2`–`2`–`2`–`1` raw Hough matches) | **Proven:** `A4` (`isolated_non_structural_stroke`) rejects genuine short/window-broken wall segments `< 10% minDim` when unpaired. | `fn-root-cause-traces.json` (`rejectedByStageA.isolated_non_structural_stroke`) | **Medium** | **High** |
| `ABL-007` | `ramsey-house` | `rm-1f-kit-s` and short wing wall (`Recall` `0.789 -> 0.684` between `EXP-10`/`EXP-11a` and `EXP-12`) | **Proven:** `B3` (`t_junction_snap`) shifts short endpoint segments onto perpendicular lines across gaps `<= tolerancePx`, dropping coverage below 45%. | `ablation-results.json` (`EXP-10` R=`0.789`, `EXP-11b` R=`0.737`, `EXP-12` R=`0.684`) | **Medium** | **High** |
| `ABL-008` | `complex-house` | `cx-bay-lv` (`0` raw Hough segments) | **Proven:** Absent from raw `HoughLinesP` output (`length < 4% * side` or broken by window hatch). | `fn-root-cause-traces.json` (`absent_in_raw_hough`) | **Low** | **High** |
