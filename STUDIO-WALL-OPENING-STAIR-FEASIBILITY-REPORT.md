# Studio — Wall, Opening & Stair Extraction Feasibility Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## Final Feasibility Decision: **`PARTIALLY FEASIBLE — ADDITIONAL GEOMETRIC EVIDENCE REQUIRED`**

*(Zero production `src/` files modified · Zero live AI calls · `$0.00` spent · No commits, pushes, migrations, or deployments.)*

---

## 1. Existing Extraction Architecture & Data Flow
Inspected `opencv-structural.ts`, `structural.ts`, `structural.worker.ts`, `structural-plan.ts`, `plan-style.ts`, `ops.ts`, `sketch-model.ts`, `building.ts`, and `validate.ts`:
- `suggestStructuralReferences("floor_plan")` emits `["sketch_clean", "line_art"]`.
- `processOpenCV(cv, img, roles)` computes:
  - `line_art`: `adaptiveThreshold` + `MORPH_CLOSE(2×2)` binary ink mask.
  - `edge_map`: `GaussianBlur(3×3)` + `Canny(40, 120)` + `RETR_EXTERNAL` `majorContourCount`.
  - `straight_lines`: `HoughLinesP` normalized `StructuralLine[]` **truncated to only the `30` longest segments** (`opencv-structural.ts:116`).
- `inferPlanRegions(img, linework)` performs 4-neighbor paper flood-fill solely for 2D plan colouring (`stylePlanPixels`).
- **Critical Finding:** Grep across `src/lib/image-processing/` confirmed **zero** algorithms for wall centerline pairing, hatched/poché filtering, door/window symbol recognition, opening width extraction, stair tread/arrow parsing, or text/furniture suppression.

## 2. Empirical Results Across Documented Fixtures (`test-results/wall-opening-stair-feasibility/`)

Using Studio's real `processOpenCV` + deterministic parallel-pair diagnostic (`<= 3°` angle, `0.4%–3.5%` min-dimension spacing, `>= 40%` longitudinal overlap):

| Fixture | Size | `majorContour` | Hough Lines | Exposed (`evidence.lines`) | Paired Lines | Unpaired Lines | Centerline Candidates | Doors / Windows / Stairs Detected |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `complex-house.jpg` | `842×569` | `1` | `455` | `30` | `372` | `83` | `994` | `0 / 0 / 0` |
| `tower-house.jpg` | `1415×1493` | `0` | `697` | `30` | `526` | `171` | `829` | `0 / 0 / 0` |
| `ramsey-house.png` | `640×522` | `4` | `445` | `30` | `378` | `67` | `1142` | `0 / 0 / 0` |
| `synthetic-12x8.png` | `1536×1024` | `1` | `84` | `30` | `80` | `4` | `150` | `0 / 0 / 0` |

### Per-Fixture Category Evaluation

| Fixture | Exterior Walls | Interior Walls | Wall Junctions | Doors | Windows | Stairs | Furniture Rejection | Text / Dim Rejection |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `complex-house.jpg` | **Partially validated** (strong blue parallel pairs incl. angled bay) | **Partially validated** (partition edges detected, mixed w/ kitchen island) | **Insufficient evidence** (untrimmed line fragments) | **Insufficient evidence** (`0` detected; swing leaves appear as red/unpaired strokes) | **Insufficient evidence** (`0` detected) | **Rejected** (`16 Stg.` treads paired as parallel wall bands) | **Rejected** (sofa, dining table, counters paired in blue) | **Rejected** (`BRH 87.50`, `Formal Living` text paired as walls) |
| `tower-house.jpg` | **Rejected** (`majorContourCount: 0`; solid-poché bay/porch fragmented) | **Rejected** (coffer ceiling grids & poché noise heavily paired) | **Insufficient evidence** | **Insufficient evidence** (`0`) | **Insufficient evidence** (`0`) | **Insufficient evidence** (`0`; curved bay stairs fragmented) | **Rejected** (coffer beams indistinct from walls) | **Rejected** (`30 FEET` scale bar & title paired as walls) |
| `ramsey-house.png` | **Rejected** (two floor plans merged on one sheet + title frame) | **Rejected** (dense overlaps) | **Insufficient evidence** | **Insufficient evidence** (`0`) | **Insufficient evidence** (`0`) | **Insufficient evidence** (`0`) | **Rejected** (legend box paired into dense grid) | **Rejected** (HABS border, witness lines & stamps paired) |
| `synthetic-12x8.png` | **Partially validated** (clean double/edge strokes detected) | **Partially validated** (clean orthogonal partitions) | **Insufficient evidence** | **Insufficient evidence** (`0`) | **Rejected** (window blue lines indistinguishable from wall strokes) | **Not applicable** (no stair drawn) | **Not applicable** | **Rejected** (title & room text strokes paired in blue) |

## 3. Domain Findings

- **Wall Extraction:** **Partially feasible on clean CAD plans (`complex-house`, `synthetic-12x8`) only as raw edge segments**, blocked from autonomous canonical `Geometry.walls` because: (1) `processOpenCV` exposes only top `30` lines, (2) parallel edge pairing picks up stair treads, ceiling beams, dimension lines, title borders, furniture, and text glyphs at high false-positive rates (`150`–`1142` duplicate centerline fragments), and (3) thick-wall intersection/junction graphs are missing.
- **Opening Extraction:** **Not feasible in current pipeline (`0 / 4` fixtures).** No arc/circle swing detector, no jamb gap detector, and no glazing-line classifier exist; `buildingFromSketch` cannot place `openings` without per-opening polylines (`region` & wall interruptions are insufficient).
- **Stair Extraction:** **Not feasible in current pipeline (`0 / 4` fixtures).** Dense parallel tread hatching in `complex-house.jpg` was misclassified as parallel wall segments; direction arrows (`Up`/`Down`) and upper-floor destination slabs (`toLevelId`) cannot be extracted or inferred from a single-level 2D drawing alone.
- **Geometry Validation:** Preserved `validateGeometry()` strictly rejects uncleaned flood-fill contours (`7/7` slabs self-intersect) and warns on unsupported stairs (`Case C`).

## 4. What Is Proven vs. Required for Future Work
- **Proven:** Existing `processOpenCV` captures wall-aligned edge directions + `inferPlanRegions` isolates clean 2D room paper masks when doorways are closed; `validateGeometry()` reliably blocks defective contours.
- **Partially supported:** Clean orthogonal wall candidates on uncluttered single-plan vector sheets (`synthetic-12x8.png`, `complex-house.jpg`).
- **Unknown without extra evidence:** Scale calibration, physical wall thickness, door swing/clear width, window sill/head height, upper-floor layout, and roof geometry.
- **Required future implementation (not implemented here; awaiting explicit approval):** OCR/text-mask suppression before Hough line detection, hatched-wall/poché morphological isolation, junction/T-corner graph snapping, arc/symbol door-and-window classifier, and explicit walls-first `layout` registration (`AI_RECOGNITION=layout`) rather than raw flood-fill or Hough lines alone.

## 5. Verification & Final Git State
- `npx vitest run tests/unit/eval/wall-opening-stair-feasibility.test.ts tests/unit/eval/semantic-geometric-investigation.test.ts tests/unit/visual/structural.test.ts --maxWorkers=1`: **PASS (`3 / 3` files, `6 / 6` tests, `8.62s`, `EXIT_VITEST=0`)**
- `npx tsc --noEmit`: **PASS (`EXIT_TSC=0`)**
- `npx eslint tests/unit/eval/wall-opening-stair-feasibility.test.ts`: **PASS (`EXIT_LINT=0`, `0` errors, `0` warnings)**
- **Final Git state:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`, `0` staged · `7` unstaged modified preserved · `2,171` untracked entries preserved; zero production `src/` edits, zero API calls, zero migrations, zero commits/pushes/deployments.
