# STUDIO — AI-First Architectural Drawing Understanding Report

**Final Decision:** **`AI-FIRST ARCHITECTURAL UNDERSTANDING PLAN READY`**  
**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Production `src/` Changes:** None (`0` — architecture investigation & plan only)  
**AI API Spend:** `$0.00` (offline inspection only; zero live Gemini/OpenAI calls)

---

## 1. Executive Summary

Inspecting Studio's actual Vision, Gemini, and Geometry codebase reveals a crucial architectural truth: **Studio already contains the core foundation of an AI-first walls-first pipeline**, but it is currently split across two disconnected paths and undermined when single-pass bounding-box output or standalone OpenCV heuristics are relied upon:

1. **Existing AI-First Walls-First Path (`readLayout()` → `planLayout()` → `elementsFromLayout()` → `buildingFromSketch()`):**
   - [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts) already prompts Gemini to return `WireLayout` (`walls`, `ovals`, `labels`, `openings`, `stairs`) on a `0..1000` grid.
   - [layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts) deterministically joins walls (`joinWalls()`), extracts enclosed room polygons via `@pascal-app/core` (`extractRooms()`), assigns labels, and surfaces `LayoutIssue`s (`unnamed_room`, `several_names`, `label_outside`, `open_end`, `no_rooms`, `stair_ambiguous`).
   - [building.ts](file:///c:/prompt-enhancer/src/lib/geometry/building.ts) builds `Geometry` directly from `layout.walls` when `model.layouts` is present.
2. **Why Current Results Still Fail or Degrade:**
   - **Single-pass `Analysis` fallback produces `region` boxes without `shape` polygons:** As proven in [execution-result.json](file:///c:/prompt-enhancer/test-results/luna-single-request-live-2/execution-result.json), 12/12 semantic elements had `hasShape: false`, causing `buildSketchModel()` to return `null` (`geometryConstructed: false`).
   - **Standalone OpenCV (`processOpenCV` + Stage A/B) cannot disambiguate architectural semantics:** Our Stage A/B audits proved that `65.2%–85.1%` of retained OpenCV false positives share the main connected component with real walls (kitchen counters in `complex-house`, ceiling coffers in `tower-house`, inset HABS borders in `ramsey-house`), while raw OpenCV room contours fail `validateGeometry()` with self-intersections (`semantic-geometric-investigation.test.ts`).
   - **`reviewCall()` / `applyReview()` is implemented in [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts) but not wired into `withRecognition()`** ([vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts)), and Stage A/B `wallGraph` is not passed as low-priority geometric snap evidence.

**Core Architectural Principle:**  
**Gemini AI** serves as the primary semantic & structural interpreter (identifying rooms, walls, openings, stairs, columns, furniture, dimensions, and multi-plan sheet regions while separating observed evidence from inference). **Deterministic geometry** (`joinWalls`, `planLayout`, `buildSketchModel`, `buildingFromSketch`, `validateGeometry`) constructs and validates the canonical model. **OpenCV Stage A/B (`wallGraph`)** acts strictly as *supporting pixel-alignment evidence*, never overriding stronger AI architectural interpretation.

---

## 2. Current Architecture & Component Reuse

| Layer | Existing Module | Current Role | Reuse in AI-First Pipeline |
|---|---|---|---|
| **Client Prep** | [opencv-structural.ts](file:///c:/prompt-enhancer/src/lib/image-processing/opencv-structural.ts), [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts) | Produces `line_art`, `edge_map`, `lines` (`<= 30`), `wallGraph`, `wallFilterMetrics` | **Keep as supporting evidence** (pixel-snap hints & line verification, never authoritative over AI). |
| **AI Analysis** | [vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts), [prompts.ts](file:///c:/prompt-enhancer/src/lib/gemini/prompts.ts) | `analyzeVision` → `AnalysisProviderSchema` + `withRecognition` (`readLayout` / `recogniseDrawing` / `readJointly`) | **Primary interpreter:** elevate `readLayout` + `reviewCall` and enrich schema with wall thickness/provenance, columns, stairs, and multi-plan subregions. |
| **Topology** | [layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts), [layout-elements.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-elements.ts) | `joinWalls()`, `extractRooms()`, `LayoutIssue` flagging, `elementsFromLayout()` | **Reuse directly** as deterministic topology engine between Gemini's `WireLayout` and `SketchModel`. |
| **Sketch & Protection** | [sketch-model.ts](file:///c:/prompt-enhancer/src/lib/vision/sketch-model.ts), [reconcile.ts](file:///c:/prompt-enhancer/src/lib/vision/reconcile.ts), [resolution.ts](file:///c:/prompt-enhancer/src/lib/vision/resolution.ts), [tools.ts](file:///c:/prompt-enhancer/src/lib/vision/tools.ts) | Provenance tracking (`confirmed`, `observed`, `inferred`), `replaceSketchLayout()`, `preservesReferenceGeometry()`, `allowConfirmedOverride` | **Preserve intact**; enforces that confirmed geometry is never overwritten. |
| **Canonical Builder & Validation** | [building.ts](file:///c:/prompt-enhancer/src/lib/geometry/building.ts), [validate.ts](file:///c:/prompt-enhancer/src/lib/geometry/validate.ts) | `buildingFromSketch()`, `validateGeometry()` | **Preserve intact**; consume enriched `PlanLayout` + `SketchModel` without weakening validation. |

---

## 3. Fixture-by-Fixture Diagnostic (Offline Evidence)

| Fixture | Primary Failure Mode Today | Root Cause Category | How AI-First Pipeline Resolves It |
|---|---|---|---|
| **Synthetic 12×8** | Clean `1.000` OpenCV wall F1, but Stage B has `null` thickness on `wall-edge-8` and bridges across blue window/door markers with no opening cutouts. | Schema / semantic omission in OpenCV-only path | Gemini `WireLayout` identifies the 6 rooms, 9 walls, and exact perimeter window/door `openings` (`kind`, `at`, `ends`) for deterministic cutout. |
| **Complex House** | Captured AI response ([execution-result.json](file:///c:/prompt-enhancer/test-results/luna-single-request-live-2/execution-result.json)) identified 7 rooms + stair + openings semantically, but `shape: null` gave `geometryConstructed: false`. OpenCV Stage A/B retained `16` kitchen-counter/furniture FPs (`P=0.524`). | Missing geometric coordinates in single-pass `Analysis`; OpenCV connectivity confusion | Gemini `WireLayout` traces exterior hatched walls + angled bay + interior partitions while explicitly excluding Kitchen counters, island, dining table, and Family armchairs; `reviewCall()` verifies missing bay segments; OpenCV `wallGraph` snaps Gemini endpoints to exact pixel edges. |
| **Tower House** | OpenCV Stage A/B retained `58` ceiling coffer beam FPs (`Junction P=0.196`) and struggled with curved semicircular stair bay. | OpenCV cannot distinguish reflected-ceiling coffers from solid walls; curved stair ambiguity | Gemini distinguishes solid-black structural masonry walls from dashed ceiling coffer grids, traces the curved bay (`curved: true, via`), marks the radial stair (`curved: true`), and flags uncertain porch/coffer areas for review. |
| **Ramsey House** | Multi-plan sheet (`FIRST FLOOR PLAN` + `SECOND FLOOR PLAN` + `DOOR SCHEDULE` + HABS border) caused OpenCV to retain `10` inset border FPs + `32` parallel dimension FPs and prune short walls (`A4`). | Multi-drawing sheet + inset border + dimension-chain confusion | Gemini segments the sheet into distinct level sub-plans (`First Floor`, `Second Floor`), ignores the HABS border, door schedule, and dimension chains, and links scale bars (`FEET`/`METERS`) without inventing dimensions. |

---

## 4. Validation & Correction Strategy

Constructed `Geometry` is cross-checked against five independent sources before acceptance:
1. **Original Drawing Pixels / Supporting OpenCV (`wallGraph`):** Snap AI wall endpoints to nearby high-confidence pixel edges only within tight pixel tolerance (`<= 1.5% minDim`) and *only* when consistent with AI orientation; never let low-confidence OpenCV lines delete or override an AI-identified wall.
2. **AI Visual Self-Review (`reviewCall()` / `applyReview()`):** When `planLayout()` reports `open_end`, `no_rooms`, or `unnamed_room`, run the existing 1-call red-line overlay review to recover missed partitions or drop false edges.
3. **Geometric Constraints (`validateGeometry()`):** Enforce non-self-intersection, positive room area, and valid opening host-wall bounds; reject invalid polygons rather than silently repairing them.
4. **Architectural Topology (`LayoutIssue`):** Surface `unnamed_room`, `several_names`, `open_end`, and `stair_ambiguous` to the user rather than guessing room splits or stair connectivity.
5. **User-Confirmed Information (`confirmed` provenance & `preservesReferenceGeometry()`):** Never overwrite user-confirmed walls, dimensions, or rooms during AI re-runs.

**Auto-correct vs User Clarification:**
- *Automatic (bounded, deterministic):* Near-axis orthogonalization (`< 5°`), small junction gap closure (`joinWalls`), and 1-round `reviewCall` when `planLayout` detects `open_end` or `no_rooms`.
- *User Clarification Required:* Missing scale/dimensions (`scale.present === false`), conflicting labels (`several_names`), multi-plan sheet primary floor selection, `stair_ambiguous`, and any edit touching `provenance === "confirmed"` geometry.

---

## 5. Risks & Limitations

- **Token & Latency Budget:** Adding `reviewCall()` adds 1 Gemini call per problematic plan reference; must stay within `RECOGNITION_BUDGET.maxCalls`.
- **Pixel Coordinate Drift in Vision Models:** Raw LLM `0..1000` coordinates can drift by 5–15 px on dense plans (`tower-house`, `ramsey-house`); bounded pixel-alignment against high-confidence Stage A/B segments mitigates this without letting OpenCV override AI semantics.
- **No Uncalibrated Metric Fabrication:** Without a confirmed scale bar or dimension, `buildingFromSketch()` must keep `basis.kind = "proportional"`.
