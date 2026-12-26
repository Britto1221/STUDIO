# Studio — Luna Analysis to Canonical 3D Geometry Investigation Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## Final Decision: **`GEOMETRY CONSTRUCTION BLOCKED — INSUFFICIENT EVIDENCE`**

- **Additional API spending:** `$0.00` (`0` live Luna or Hydrogen calls made)
- **Production `src/` changes:** **None** (preserving `buildSketchModel`'s safeguard against fabricating geometry from bounding-box crops alone)

---

## 1. Exact Data-Flow & Root-Cause Trace
1. **Live response inspected:** `test-results/luna-single-request-live-2/execution-result.json` (`200 OK`, valid `Analysis` JSON, `12` elements, `scale.present = false`, `unsupportedDimensionsInvented = false`).
2. **Why `hasShape === false` on all 12 elements:** In `src/lib/vision/schemas.ts:154`, `Element.shape` (`ElementShape` polygon/polyline/circle/ellipse/arc) is optional, whereas `Element.region` (`{ x, y, w, h }`) is required (`Region.nullable()`). Because the single-request JSON call did not run Studio's walls-first `layout` pass (`AI_RECOGNITION=layout`, `src/lib/vision/layout-elements.ts`) or request per-room/opening `shape.points` contours, `gpt-6-luna` returned only bounding `region` rectangles for 8 elements and `shape: undefined` on all 12.
3. **Why `buildSketchModel(analysis)` returned `null`:** In `src/lib/vision/sketch-model.ts:36`, `buildSketchModel` intentionally requires a usable `element.shape` outline so walls and slabs reflect actual drawn outlines rather than rectangular crop boxes.

## 2. Element Evidence & Empirical Feasibility Analysis

| Category | Count | Coordinate Grounding in Live Response | Provenance Classification | Reconstruction Feasibility |
| --- | ---: | --- | --- | --- |
| Rooms (`eat_in_kitchen`, `pantry`, `laundry_storage`, `half_bath`, `entrance`, `formal_living_dining`, `family`) | 7 | Normalized bbox `region` (`0..1`) only (`hasShape: false`) | **Verified (label & rough area)** / **Blocked (wall boundary)** | **Unsafe** as 3D walls: `entrance` `[0.21..0.63, 0.66..0.98]` **100% overlaps** `half_bath` `[0.21..0.35, 0.81..0.98]` (`0.0238` norm area); `eat_in_kitchen` bbox flattens angled bay into a rectangle. |
| Circulation (`stair`) | 1 | Normalized bbox `region` (`0.51..0.63, 0.66..0.85`) only (`hasShape: false`) | **Verified (presence)** / **Blocked (path & landing)** | **100% inside `entrance` bbox**; lacks walking-line polyline (`path`), direction, and upper-floor destination slab. |
| Envelope & Openings (`exterior_walls`, `interior_partitions`, `perimeter_windows`, `door_openings`) | 4 | `region: null`, `shape: undefined` | **Verified (existence)** / **Blocked (all geometry)** | Zero wall thickness, zero door swing/width coordinates, zero window spans; erecting bbox walls creates sealed boxes with `0` openings. |
| Scale & Vertical Levels | — | `scale.present = false`, `dimension: null` (`12/12`) | **Unknown** | Preserved as unknown (`scale.present: false`, `8` `missingInformation` items). |

## 3. Verified Code & Test Results (Zero Live Calls)
- **Files created (tests-only, unstaged):** [tests/unit/eval/luna-analysis-geometry.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/luna-analysis-geometry.test.ts) (proves preserved live response parses cleanly, `buildSketchModel(analysis)` returns `null`, `half_bath`/`stair` 100% bbox overlap inside `entrance`, and contrasts with traced `complex-house.jpg` Case `b` which yields validated canonical geometry + PNG renders when `shape.points` are supplied).
- **Commands executed after final edit:**
  - `npx vitest run tests/unit/eval/luna-analysis-geometry.test.ts tests/unit/eval/luna-single-request.test.ts tests/unit/vision/sketch-model.test.ts tests/unit/vision/real-floor-plans.test.ts`: **PASS (`4 / 4` files, `20 / 20` tests, `10.79s`, `EXIT_VITEST=0`)**
  - `npx tsc --noEmit`: **PASS (`EXIT_TSC=0`)**
  - `npx eslint tests/unit/eval/luna-analysis-geometry.test.ts`: **PASS (`EXIT_LINT=0`, `0` errors, `0` warnings)**

## 4. Path Forward (Requires Separate Future Authorization)
To construct defensible canonical 3D geometry from `complex-house.jpg`, the model request must either supply normalized per-room/per-opening `ElementShape` contours (`shape.kind` + `shape.points`) or run Studio's walls-first layout extraction — **never** promote overlapping rectangular `region` crop boxes into walls.
