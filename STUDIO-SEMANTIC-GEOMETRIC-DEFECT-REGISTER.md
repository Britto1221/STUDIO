# Studio — Semantic + Geometric Reconstruction Defect Register

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

| ID | Severity | Stage / Component | Empirical Defect | Evidence | Status |
| --- | --- | --- | --- | --- | --- |
| SG-01 | **Critical** | Raw `inferPlanRegions` contour → `buildingFromSketch` | Door-swing pinch vertices & vertex snapping produce self-intersecting slab outlines (`7 / 7` slabs fail `validateGeometry` with `"Slab outline crosses itself."`). | `semantic-geometric-investigation.test.ts` + `complex-house-hybrid-{top,axonometric}.png` | **Caught & Blocked** (`validateGeometry` preserved) |
| SG-02 | **High** | `line_art` / flood-fill vs built-in fixtures | Heavy dark kitchen counter/island & sink strokes carve false interior wall notches out of room interiors (`Eat-in Kitchen`, `1/2 Bath`, `Laundry Storage`). | `complex-house-extracted-polygons-overlay.png` & `complex-house-hybrid-axonometric.png` | **Open** (requires fixture/door-arc filtering + walls-first layout) |
| SG-03 | **High** | `line_art` door leaves | Open door swing arcs attached to wall lines become diagonal fin walls protruding into rooms (`Formal Living`, `Family`, `Eat-in Kitchen`). | Visual inspection of `complex-house-hybrid-{top,axonometric}.png` | **Open** |
| SG-04 | **High** | `processOpenCV` (`HoughLinesP`) + `inferPlanRegions` | Inner clear paper regions miss door/window coordinates (`openings: 0`), stair tread path (`stairs: 0`), and leave `~0.014` double-line hatched wall thickness gaps between neighbouring rooms. | `HYBRID_RESULT` (`openings: 0`, `stairs: 0`) | **Open** (requires walls-first centerline graph) |
| SG-05 | **Fixed (Test Harness)** | `semantic-geometric-investigation.test.ts` | `async function loadOpenCv()` returning `cv` triggered Emscripten `.then` infinite microtask loop; `new cvAny.Mat.zeros` failed `TS7009`. | Terminated PID `14764`; fixed via `return { cv }` & static `Mat.zeros` | **Resolved** (`EXIT_VITEST=0`, `EXIT_TSC=0`) |
