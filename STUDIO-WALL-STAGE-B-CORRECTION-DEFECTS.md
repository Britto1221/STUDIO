# STUDIO — Stage B Correction Defect Register

**Date:** 2026-12-24  
**Scope:** Resolved Stage B `B1` defects vs explicitly deferred Stage A/Stage C defects.

---

## 1. Defects Resolved in This Task

| Defect ID | Fixture(s) | Description | Resolution & Verification |
|---|---|---|---|
| `ABL-001` | `complex-house`, `ramsey-house` | Greedy `B1` merged collinear segments across perpendicular `L`/`T` junctions (`cx-bay-top`, `cx-kit-liv`, `rm-2f-left`, `rm-2f-right`). | Resolved via `B1b` junction-bounded collinear merging (`hasPerpendicularJunctionBetween()`). Verified by overlay inspection & `wall-extraction.test.ts`. |
| `ABL-002` | `complex-house` | `B1` pulled `cx-left` (`x=34`) 20 px inward onto adjacent Kitchen counter front line (`x=54`). | Resolved via `B1a` separated double-line pairing with `thicknessPx` cabinetry-shift & length-ratio guards. Verified in `complex-house-accuracy-audit-overlay.png` & `wall-extraction.test.ts`. |

---

## 2. Explicitly Deferred Defects (Out of Scope Per Task Constraints)

These defects remain open and were intentionally NOT modified in this Stage B task:

| Defect ID | Fixture(s) | Deferred Issue | Current Impact |
|---|---|---|---|
| `DEF-001` | `complex-house` | Kitchen furniture/counter & living-room furniture false positives | `16` furniture FPs remain in `complex-house` (`B1a` prevents them from shifting `cx-left`, but Stage A still retains them). |
| `DEF-002` | `tower-house` | Ceiling coffer beam false positives | `58` coffer FPs remain in `tower-house` (`Junction P = 0.196`). |
| `DEF-003` | `ramsey-house` | Inset drawing sheet borders & dimension chains | `10` sheet border FPs + `32` parallel/dimension FPs remain in `ramsey-house`. |
| `DEF-004` | `complex-house`, `tower-house`, `ramsey-house` | Unpaired short/window-broken wall segments pruned by `A4` & stair contamination (`A3`) | `4`, `3`, and `4` reference walls still missed (`cx-bay-l45`, `tw-wc-h`, `rm-1f-kit-w`, etc.). |
| `DEF-005` | All | Stage C wall polygons, door/window extraction, stair reconstruction, calibrated scale, and canonical 3D integration | Withheld pending Stage A FP filtering and explicit owner authorization. |
