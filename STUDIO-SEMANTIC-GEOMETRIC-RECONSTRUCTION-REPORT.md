# Studio — Semantic + Geometric Floor-Plan Reconstruction Investigation Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## Final Decision: **`RECONSTRUCTION BLOCKED — INSUFFICIENT IMAGE GEOMETRY`**

- **Additional API spending:** `$0.00` (`0` live Luna or Hydrogen requests made)
- **Production `src/` changes:** **None** (existing `buildSketchModel`, `validateGeometry`, and routing preserved intact)

---

## 1. Existing Image-Processing & Pipeline Discovery

Inspected Studio's existing image-processing and vision handoff modules:
- `src/lib/image-processing/opencv-structural.ts` (`processOpenCV`: `adaptiveThreshold` → `line_art`, `Canny` → `edge_map` + `majorContourCount`, `HoughLinesP` → `straight_lines`)
- `src/lib/image-processing/plan-style.ts` (`inferPlanRegions`: connected-component paper flood-fill designed to wash paper pixels in 2D rendered plans)
- `src/lib/vision/sketch-model.ts` (`buildSketchModel`) & `src/lib/geometry/building.ts` (`buildingFromSketch`) & `src/lib/geometry/validate.ts` (`validateGeometry`)

## 2. Empirical Results on `complex-house.jpg` + Live Luna Semantic Analysis

Running Studio's real OpenCV + `inferPlanRegions` logic on `tests/fixtures/real-floor-plans/complex-house.jpg` (`842 × 569`) produced two sharp, empirical findings:

1. **2D Room Mask Segmentation & 1:1 Semantic Association SUCCEEDED (`7 / 7`):**
   - `processOpenCV` extracted continuous `line_art`, `1` major building envelope contour (`verts: 7`, area `333,938`), and `455` `HoughLinesP` line segments.
   - Connected-component flood-fill extracted **all `7` non-overlapping room regions** cleanly (resolving the bbox overlap between `Entrance` and `1/2 Bath`):
     - `Eat-in Kitchen` (IoU `0.790`), `Formal Living / Formal Dining` (`0.892`), `Pantry` (`0.494`), `Entrance` (`0.659`), `Laundry Storage` (`0.833`), `Family` (`0.792`), `1/2 Bath` (`0.627`).
2. **Direct Contour → Canonical 3D Wall/Slab Reconstruction FAILED `validateGeometry()` (`7 / 7` Slabs):**
   - Because `inferPlanRegions` was designed for paper colouring rather than hatched CAD wall-centerline extraction, tracing contours (`cv.findContours` + `approxPolyDP`) over raw flood-fill masks turned door-swing leaves into interior fin walls, carved kitchen counters/islands out of the `Eat-in Kitchen` slab, left ~`0.014` double-line wall-thickness gaps between adjacent rooms, extracted `0` openings and `0` stairs, and triggered **`validateGeometry()` self-intersection errors (`"Slab outline crosses itself."`) on all `7 / 7` slabs**.
   - Visual comparison against traced Case B (`docs/validation/floor-plans/contact-sheet.png` row B) confirms Studio's `validateGeometry()` and `buildSketchModel()` safeguards are behaving accurately by blocking uncleaned paper-mask contours.

## 3. Stalled Test Investigation Note (Resolved)
- During regression testing, `tests/unit/eval/semantic-geometric-investigation.test.ts` initially stalled (`task-1216`, PID `14764` at `1,354s` single-core CPU spin) because `async function loadOpenCv()` executed `return cv;` — triggering V8's recursive Thenable unwrap loop on Emscripten's `cv.then(cb)` which passes `cv` back to the resolver.
- Terminated PID `14764` cleanly and fixed the helper to return `{ cv }` (`const { cv } = await loadOpenCv()`) plus removed `new` before static `cvAny.Mat.zeros(...)` (`TS7009`).

## 4. Verification Executed (`$0.00` live spend)
- **File created (tests-only, unstaged):** [tests/unit/eval/semantic-geometric-investigation.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/semantic-geometric-investigation.test.ts)
- `npx vitest run tests/unit/eval/semantic-geometric-investigation.test.ts tests/unit/eval/luna-analysis-geometry.test.ts tests/unit/eval/luna-single-request.test.ts tests/unit/visual/structural.test.ts`: **PASS (`4 / 4` files, `14 / 14` tests, `5.14s`, `EXIT_VITEST=0`)**
- `npx tsc --noEmit`: **PASS (`EXIT_TSC=0`)**
- `npx eslint tests/unit/eval/semantic-geometric-investigation.test.ts`: **PASS (`EXIT_LINT=0`, `0` errors, `0` warnings)**
