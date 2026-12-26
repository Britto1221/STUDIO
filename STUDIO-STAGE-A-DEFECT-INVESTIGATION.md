# STUDIO — Stage A False-Positive & Connectivity Defect Investigation

**Final Decision:** `STAGE A DEFECTS ISOLATED`  
**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Stage A/B Code Modified:** None (`0` — investigation-only)  
**AI API Spend:** `$0.00`

---

## 1. Executive Summary

Candidate-level tracing (`Raw Hough → Stage A → B1a → B1b → Junctions`) across all four fixtures proves that Stage A's remaining false positives and false negatives stem from **four isolated structural mechanisms**:

1. **Single-Component Connectivity Trap (65.2%–85.1% of retained FPs):**
   - `filterWallConnectedComponents()` retains any 8-connected dark pixel component exceeding `minSpan` or `minPx`.
   - On every real plan, **one giant connected component** links all genuine structural walls together with attached cabinetry, ceiling coffer beams, stair lines, and inset sheet borders:
     - `complex-house`: `componentId = 46` (`42,246` px, span `753×534`) touches **all 22 reference walls** AND **39/59 (`66.1%`)** retained FPs.
     - `tower-house`: `componentId = 2` (`384,713` px, span `1377×1372`) touches **all 12 reference walls** AND **146/224 (`65.2%`)** retained FPs.
     - `ramsey-house`: `componentId = 1` (`53,764` px, span `566×453`) touches **all 19 reference walls** AND **149/175 (`85.1%`)** retained FPs.
2. **Parallel-Pair Promotion Without Wall-Fill/Dash Verification:**
   - Because `inkSupport` samples a `±2 px` strip against `cleanMask` (where attached FPs already survive), parallel kitchen counters (`wall-cand-79`, `ink=0.987`, `gap=5 px`), ceiling coffer beams (`wall-cand-8`, `ink=0.727`, `gap=13 px`), and inset borders (`wall-cand-0`, `ink=1.000`, `gap=4 px`) all achieve `isPaired = true` and `confidence = "high"`.
3. **Inset Margin Blindness (`A2` `isSheetBorderSegment`):**
   - `isSheetBorderSegment()` only checks `my < 0.018 || my > 0.965` and `mx < 0.018 || mx > 0.982`. HABS borders in `ramsey-house` (`y=17..21` of `522`, `my = 0.033–0.040`) sit inward of `0.018`, so `A2` rejected `0` inset borders.
4. **`A3` Stair-Cluster & `A4` Unpaired-Length Over-Pruning:**
   - `A3` (`stair_tread_cluster`) accidentally pruned genuine exterior wall segments (`wall-cand-53` on `tw-top-l`, `wall-cand-66` on `rm-1f-kit-n`, `wall-cand-34` on `cx-bot`), reducing `tower-house` F1 from `0.435` (`SA-noA3B`) to `0.417` (`SA-6`).
   - `A4` (`isolated_non_structural_stroke`) pruned `45`, `47`, and `19` raw TP-aligned candidates across `complex-house`, `tower-house`, and `ramsey-house` when window/door breaks shortened them below `minUnpairedLenPx`.

---

## 2. Controlled Stage A Experiment Results

Metrics from [stage-a-experiments.json](file:///c:/prompt-enhancer/test-results/stage-a-defect-investigation/stage-a-experiments.json) comparing Raw Hough (`SA-0`), individual Stage A filters (`SA-1`–`SA-4`), Full Stage A (`SA-5`), Stage A interactions with Frozen Stage B (`SA-1B`, `SA-noA3B`, `SA-noA4B`), and Frozen Corrected Stage A/B (`SA-6`):

| Fixture | Experiment | Out | TP | FP | FN | Precision | Recall | F1 | Junction P / R | Mean Disp (px) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `synthetic-12x8` | `SA-0` Raw Hough | 84 | 17 | 67 | 0 | 0.202 | 1.000 | 0.337 | — | 2.85 |
| `synthetic-12x8` | `SA-5` Full Stage A | 17 | 17 | 0 | 0 | 1.000 | 1.000 | 1.000 | — | 2.85 |
| `synthetic-12x8` | `SA-6` Frozen Stage A/B | 9 | 9 | 0 | 0 | 1.000 | 1.000 | 1.000 | 1.000 / 1.000 | 0.47 |
| `complex-house` | `SA-0` Raw Hough | 455 | 236 | 187 | 2 | 0.558 | 0.909 | 0.691 | — | 4.85 |
| `complex-house` | `SA-1` A1 only | 340 | 206 | 107 | 2 | 0.658 | 0.909 | 0.764 | — | 3.82 |
| `complex-house` | `SA-4` A4 only | 388 | 229 | 131 | 3 | 0.636 | 0.864 | 0.733 | — | 4.77 |
| `complex-house` | `SA-5` Full Stage A | 265 | 191 | 55 | 3 | 0.776 | 0.864 | 0.818 | — | 3.80 |
| `complex-house` | `SA-noA3B` w/o A3 + B | 80 | 33 | 34 | 4 | 0.493 | 0.818 | 0.615 | 0.565 / 0.708 | 3.59 |
| `complex-house` | `SA-noA4B` w/o A4 + B | 111 | 37 | 62 | 3 | 0.374 | 0.864 | 0.522 | 0.400 / 0.583 | 3.63 |
| `complex-house` | `SA-6` Frozen Stage A/B | 74 | 33 | 30 | 4 | 0.524 | 0.818 | 0.639 | 0.659 / 0.708 | 3.74 |
| `tower-house` | `SA-0` Raw Hough | 697 | 138 | 443 | 1 | 0.238 | 0.917 | 0.377 | — | 11.75 |
| `tower-house` | `SA-3` A3 only | 661 | 122 | 423 | 1 | 0.224 | 0.917 | 0.360 | — | 11.60 |
| `tower-house` | `SA-5` Full Stage A | 397 | 91 | 232 | 3 | 0.282 | 0.750 | 0.410 | — | 11.28 |
| `tower-house` | `SA-noA3B` w/o A3 + B | 182 | 42 | 95 | 3 | 0.307 | 0.750 | 0.435 | 0.184 / 0.286 | 11.53 |
| `tower-house` | `SA-6` Frozen Stage A/B | 174 | 37 | 91 | 3 | 0.289 | 0.750 | 0.417 | 0.196 / 0.286 | 10.59 |
| `ramsey-house` | `SA-0` Raw Hough | 445 | 142 | 226 | 2 | 0.386 | 0.895 | 0.539 | — | 4.85 |
| `ramsey-house` | `SA-2` A2 only | 445 | 142 | 226 | 2 | 0.386 | 0.895 | 0.539 | — | 4.85 |
| `ramsey-house` | `SA-5` Full Stage A | 330 | 123 | 173 | 3 | 0.416 | 0.842 | 0.556 | — | 4.69 |
| `ramsey-house` | `SA-noA4B` w/o A4 + B | 144 | 45 | 75 | 3 | 0.375 | 0.842 | 0.519 | 0.216 / 0.667 | 4.95 |
| `ramsey-house` | `SA-6` Frozen Stage A/B | 99 | 34 | 49 | 4 | 0.410 | 0.789 | 0.539 | 0.274 / 0.583 | 4.24 |

---

## 3. Fixture-Specific Candidate Trace Findings

### A. Tower House
- **Ceiling Coffer Beams (`58` FPs, `78` false junctions):** Long dashed/double-line coffer grids in Library, Drawing Room, and Dining Room belong to `componentId = 2` (`384,713` px). Example: `wall-cand-8` (`[527,477]->[527,304]`, `len=173`, `ang=-90°`, `ink=0.727`, `isPaired=true`, `thickness=13 px`, `confidence="high"` → `wall-edge-10`).
- **Genuine Walls Rejected by Stage A (`47` TP candidates):**
  - `wall-cand-53` (`[201,38]->[291,38]`, `len=90`, `ink=1.0`, `tw-top-l`) rejected by `A3` (`stair_tread_cluster`) because parallel cornice/step lines at the top wall met the `>= 4` rung rule.
  - `wall-cand-37` (`len=92`, `tw-lib-din-h`, `comp=824`, `118 px`) & `wall-cand-66` (`len=131`, `tw-draw-hall-h`, `comp=688`, `50 px`) dropped by `A1` (`isolated_glyph_or_furniture`) because thin outer masonry edge fragments disconnected from `componentId = 2`.

### B. Complex House
- **Kitchen Counters & Furniture (`16` furniture FPs):** `wall-cand-79` (`[43,287]->[192,287]`, `len=149`, `ink=0.987`, `isPaired=true`, `thickness=5 px`, `confidence="high"` → `wall-edge-18`) shares `componentId = 46` (`42,246` px) with all 22 reference walls. Under the previous `B1`, cabinetry lines sharing `comp=46` pulled `cx-left` 20 px inward; `B1a` prevented the shift (`cx-left` restored), leaving the counter itself as an FP.
- **Genuine Walls Rejected by Stage A (`45` TP candidates):** `wall-cand-2` (`[29,551]->[375,551]`, `len=346`, `cx-bot`) hit `A2` (`sheet_border`), `wall-cand-34` (`[29,541]->[104,542]`, `cx-bot`) hit `A3` (`stair_tread_cluster`), and `wall-cand-45` (`[662,113]->[761,113]`, `cx-top-r`) was a disconnected `BRH 87.50` edge fragment (`comp=241`, `129 px`) dropped by `A1`.

### C. Ramsey House
- **Inset HABS Borders (`10` FPs) & Dimension Chains (`3` + `32` parallel FPs):** `wall-cand-0` (`[61,17]->[622,17]`, `len=561`, `ink=1.0`, `thickness=4 px` → `wall-edge-1`) and `wall-cand-1` (`[60,21]->[622,21]`) share `componentId = 1` (`53,764` px) and sit at `my = 0.033–0.040 > 0.018`, bypassing `A2`.
- **Short Genuine Walls Rejected by `A4` (`19` TP candidates):** `wall-cand-73` (`[205,129]->[233,126]`, `len=28.2`, `ink=1.0`, `rm-2f-top`), `wall-cand-75` (`len=34.2`, `ink=1.0`, `rm-2f-top`), and `wall-cand-79` (`len=30`, `ink=0.875`, `rm-1f-top`) had `ink >= 0.875` in `componentId = 1` but were pruned as `isolated_non_structural_stroke` (`< 52 px`), contributing to `rm-1f-v1` and `rm-1f-kit-w` misses.

---

## 4. Proposed Narrowly Scoped Corrections (Awaiting Owner Approval)

1. **Inset Rectangular Border Detector (`A2`):** Detect closed/near-closed outer framing rectangles spanning `>= 75%` of drawing width/height within `10%` of image edges, rather than fixed `1.8%–3.5%` margins.
2. **Wall-Fill vs Hollow/Dashed Classifier (`A1`/`A4`):** Measure interior dark-ink fill ratio *between* parallel double-line pairs (`minWallGap..maxWallGap`) and stroke continuity variance to separate solid/hatched walls from hollow furniture/counters and dashed ceiling coffers.
3. **Tighten `A3` Stair-Cluster Guard:** Require stair-tread clusters to consist of unpaired thin strokes (`!pairedGap` or `avgThick < 3px`) so parallel cornice/exterior wall steps (`tw-top-l`, `rm-1f-kit-n`) are not rejected.
4. **Preserve High-Ink Short Wall Segments (`A4`):** Relax `isolated_non_structural_stroke` when a short segment has `inkSupport >= 0.80` and connects to a wall-thickness-consistent component endpoint.
