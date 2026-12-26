# STUDIO — Stage A Defect Register

**Date:** 2026-12-24  
**Baseline:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461` (`wall-extraction.ts` SHA-256 `01D3BCF0...`)

---

## Defect Register

| ID | Fixture(s) | Defect Type | Traced Candidate(s) | Exact Root Cause (Code-Verified) | Impact | Proposed Fix Scope |
|---|---|---|---|---|---|---|
| `SA-DEF-01` | `complex-house`, `tower-house`, `ramsey-house` | Shared-component FP retention (`65.2%–85.1%` of FPs) | `wall-cand-79` (`comp=46`), `wall-cand-8` (`comp=2`), `wall-cand-0` (`comp=1`) | `filterWallConnectedComponents()` only drops small disconnected islands; attached cabinetry, coffer beams, and inset borders touch structural walls and merge into the single giant component. | `39/59` (`complex`), `146/224` (`tower`), `149/175` (`ramsey`) retained FPs share wall component. | Measure wall-fill / hatch density between paired faces & dashed-line gaps. |
| `SA-DEF-02` | `tower-house` | Ceiling coffer beam FPs (`58` FPs, `78` false junctions) | `wall-cand-7` (`len=181`, `ink=1`), `wall-cand-8` (`len=173`, `ink=0.727`, `thick=13`) | Dashed/parallel coffer lines exceed `inkSupport >= 0.42` and pair within `maxWallGap`, receiving `confidence = "high"`. | Subdivides Library, Drawing, and Dining rooms (`Junction P = 0.196`). | Reject dashed/low-run-length strokes & hollow unhatched pairs. |
| `SA-DEF-03` | `ramsey-house` | Inset HABS sheet borders (`10` FPs) | `wall-cand-0` (`[61,17]->[622,17]`, `my=0.033`), `wall-cand-1` (`my=0.040`) | `isSheetBorderSegment()` checks `my < 0.018 || my > 0.965`; HABS borders sit inward of `1.8%` raster margin. | `A2` (`SA-2`) rejected `0` lines in `ramsey-house`. | Add inset frame-rectangle detection spanning `>= 75%` sheet extents. |
| `SA-DEF-04` | `tower-house`, `ramsey-house`, `complex-house` | Genuine walls pruned by `A3` (`stair_tread_cluster`) | `wall-cand-53` (`tw-top-l`), `wall-cand-66` (`rm-1f-kit-n`), `wall-cand-34` (`cx-bot`) | Parallel exterior cornice/dimension/ledge strokes form `>= 4` parallel segments within `treadMaxGap`. | `SA-noA3B` beats `SA-6` on `tower-house` (`F1 0.435 vs 0.417`). | Exclude thick/wall-paired or perimeter-aligned strokes from `A3`. |
| `SA-DEF-05` | `ramsey-house`, `complex-house`, `tower-house` | Short genuine walls pruned by `A4` (`isolated_non_structural_stroke`) | `wall-cand-73` (`len=28.2`, `ink=1`), `wall-cand-75` (`len=34.2`), `wall-cand-79` (`len=30`) | Window/door breaks split walls below `minUnpairedLenPx` (`max(24, 0.10*minDim)`). | Contributes to `rm-1f-v1`, `rm-1f-kit-w`, `cx-bay-l45`, `tw-wc-h` misses. | Exempt high-ink (`>= 0.80`) endpoint-connected segments from `A4`. |
| `SA-DEF-06` | `tower-house`, `complex-house` | Disconnected outer wall-edge fragments dropped by `A1` | `wall-cand-37` (`tw-lib-din-h`, `comp=824`, `118 px`), `wall-cand-45` (`cx-top-r`, `comp=241`, `129 px`) | Small edge fragments alongside text/hatch fail `minSpan`/`minPx` in `filterWallConnectedComponents()`. | Minor fragment loss (`inkSupport` drops to `0`). | Low priority; most wall span already covered by adjacent face. |
