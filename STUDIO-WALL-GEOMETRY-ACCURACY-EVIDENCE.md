# STUDIO — Wall Geometry Accuracy Audit Evidence Manifest

**Audit Date:** 2026-12-24  
**Branch:** `poc/architectural-engine`  
**HEAD Commit:** `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Git Working Tree State (prior to creating the 3 audit report markdown files):** `STAGED=0`, `UNSTAGED=9` (zero `src/` files modified during this audit), `UNTRACKED=2180`.

---

## 1. Investigation Test & Scripts

| File | Purpose | SHA-256 |
|---|---|---|
| [wall-geometry-accuracy-audit.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-geometry-accuracy-audit.test.ts) | Independent manual-reference wall/junction/dangling-endpoint accuracy evaluator and overlay generator | `205A0045AD31D19F33FEC7CDABECF6C89EA2EAFB8C6E88C67551A85CC47D0405` |

---

## 2. Source Fixtures Evaluated (Unmodified)

| Fixture | Dimensions | SHA-256 |
|---|---|---|
| `tests/fixtures/real-floor-plans/complex-house.jpg` | `842x569` | `917A5753FECEB65F8401381894BFB0809BD43194879002D2AA2ACB74EE80DF08` |
| `tests/fixtures/real-floor-plans/tower-house.jpg` | `1415x1493` | `C00BC9288F4BD510A81ADF831F6B0AD7D5527D66CDCF1D54209F7C1AFDBEAE4E` |
| `tests/fixtures/real-floor-plans/ramsey-house.png` | `640x522` | `88A37F9E325EDD5E7AB18F3674106D241CE34F2EF70BF07EBA3FEBD7B361E7C9` |
| `tests/fixtures/real-floor-plans/synthetic-residential-12x8.png` | `1536x1024` | `1FBF792B93353DCA414BC35F8908980A752801CCDC6DFD4031CE9420D5AE8803` |

*(Additional visual reference inspected: `tests/fixtures/real-floor-plans/ramsey-house.gif`, identical multi-plan sheet to `ramsey-house.png`.)*

---

## 3. Generated Audit Evidence Artifacts (`test-results/wall-geometry-accuracy-audit/`)

Existing `test-results/wall-extraction-implementation/` artifacts were left untouched. All new evidence was written to `test-results/wall-geometry-accuracy-audit/`:

| Artifact | Description | SHA-256 |
|---|---|---|
| [audit-metrics.json](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/audit-metrics.json) | Raw vs Stage A/B Precision, Recall, F1, FP breakdown, Junctions, Snaps, Dangling classification | `BBA64BB66529C6DEB5226FE652A25CBD3794B8FFF800765F06C7DBF55782CD44` |
| [raw-stage-b-dump.json](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/raw-stage-b-dump.json) | Full Stage B pixel-coordinate wall/junction/snap dump per fixture | `259692B5E74F7411C80BF4E3B840671078A0FA8C23C6CF4EE71EA7559C1A13C3` |
| [synthetic-12x8-accuracy-audit-overlay.png](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/synthetic-12x8-accuracy-audit-overlay.png) | Reference walls + TP/FP/FN/Junctions/Dangling overlay (`synthetic-residential-12x8.png`) | `95318B13D2589AAB0A48143199B714B1F9854ECD20C3463FC8CFB9ADEA9EC9CD` |
| [complex-house-accuracy-audit-overlay.png](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/complex-house-accuracy-audit-overlay.png) | Reference walls + Uncertain boxes + TP/FP/FN/Junctions/Dangling overlay (`complex-house.jpg`) | `33D34386CB97449A7D0E850B45F3786D690BB986081E2D89621159B8CFC421EA` |
| [tower-house-accuracy-audit-overlay.png](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/tower-house-accuracy-audit-overlay.png) | Reference walls + Uncertain boxes + TP/FP/FN/Junctions/Dangling overlay (`tower-house.jpg`) | `F32735A339D375395612423331CDF8766071E3FA1408017C9392D403B7DA8A34` |
| [ramsey-house-accuracy-audit-overlay.png](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/ramsey-house-accuracy-audit-overlay.png) | Reference walls + Uncertain boxes + TP/FP/FN/Junctions/Dangling overlay (`ramsey-house.png`) | `C6E232902BBE2152271FCD838EBC91528314E8F2B92A6E45A32E8BD3A2924CF4` |

### Overlay Visual Legend
- **Translucent green thick lines:** Manual reference walls
- **Dashed yellow boxes / orange dashed lines:** Uncertain regions & segments excluded from scored precision/recall
- **Blue lines:** True Positive Stage B walls matching reference walls
- **Red lines:** False Positive Stage B walls
- **Purple dashed lines:** False Negative reference walls (`< 45%` length coverage)
- **Dark green dots / Dark red dots:** Genuine vs False multi-wall junctions
- **Orange / Light red small dots:** Dangling endpoints (`endpoint` junctions)

---

## 4. Verification Commands & Exit Codes

1. **Regression, Feasibility, Vision & Canonical Geometry Vitest Run (`--maxWorkers=1`):**
   - `npx vitest run tests/unit/eval/wall-geometry-accuracy-audit.test.ts tests/unit/eval/wall-extraction.test.ts tests/unit/eval/wall-opening-stair-feasibility.test.ts tests/unit/eval/semantic-geometric-investigation.test.ts tests/unit/vision/real-floor-plans.test.ts tests/unit/visual/structural.test.ts tests/unit/geometry/ --maxWorkers=1`
   - Result: **25 test files passed, 215/215 tests passed** (`73.81s`), `EXIT_VITEST=0`.
2. **Full TypeScript Check:**
   - `npx tsc --noEmit` -> `EXIT_TSC=0`.
3. **ESLint on New Audit Test:**
   - `npx eslint tests/unit/eval/wall-geometry-accuracy-audit.test.ts` -> `EXIT_LINT=0`.

---

## 5. Known Limitations
- Manual reference annotations are primary structural wall centerlines visually verified from the 4 raster fixtures; minor window-mullion/chimney/staircase regions are explicitly boxed as `uncertain` and excluded from scored precision/recall.
- `ramsey-house.png` (`640x522`) is a dual-plan sheet with dense dimension chains overlapping exterior walls, so its `duplicate_or_spurious_parallel` FP bucket includes parallel dimension lines outside the wall perimeter.
