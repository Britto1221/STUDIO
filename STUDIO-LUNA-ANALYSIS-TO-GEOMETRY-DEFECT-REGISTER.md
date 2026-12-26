# Studio — Luna Analysis to Geometry Defect Register

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

| ID | Severity | Source / Location | Defect Description | Empirical Evidence | Disposition |
| --- | --- | --- | --- | --- | --- |
| G-01 | **Critical (Blocked)** | `test-results/luna-single-request-live-2/execution-result.json` + `schemas.ts:154` | All 12 returned elements omit `ElementShape` polygons/polylines (`hasShape: false`); 4 wall/opening groups also have `region: null`. | Verified via `luna-analysis-geometry.test.ts` (`elements.every(e => e.shape === undefined)`); `buildSketchModel` returns `null`. | **Preserved intentionally** (prevents hallucinated walls). |
| G-02 | **High** | Live response `entrance` vs `half_bath` & `stair` bboxes | Axis-aligned `region` crop box for `entrance` (`0.21..0.63, 0.66..0.98`) completely swallows `half_bath` (`0.21..0.35, 0.81..0.98`, `0.0238` overlap = 100%) and `stair` (`0.0228` overlap = 100%). | Verified mathematically in `luna-analysis-geometry.test.ts`. | **Open** (requires polygon outlines / holes, not bboxes). |
| G-03 | **High** | Live response `eat_in_kitchen` (`0.04..0.35, 0.03..0.56`) | Rectangular bbox flattens the upper-left angled kitchen bay and interior notch into a false rectangle vs `complex-house.jpg`. | Visual inspection vs `docs/validation/floor-plans/contact-sheet.png` row B (`complex-house.jpg`). | **Open** (polygon `shape.points` needed). |
| G-04 | **Medium** | Live response `door_openings` & `perimeter_windows` (`region: null`) | Openings are reported as 2 aggregate summary items with zero door/window coordinates or swing directions; rectangular walls built from regions would enclose rooms with `0` doors. | Verified in `execution-result.json` (`withoutRegion` = 4 elements). | **Open** (per-opening `polyline` coordinates needed). |
