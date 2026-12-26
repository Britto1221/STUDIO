# STUDIO — AI-First Architectural Pipeline Implementation Plan

**Date:** 2026-12-24  
**Status:** Phased plan (awaiting explicit owner approval before any `src/` edits)

---

## 1. End-to-End Target Data Flow

```text
[Uploaded Drawing(s)]
   │
   ├─► (Local, Optional Supporting Evidence)
   │     processOpenCV() → Stage A/B wallGraph (high-conf pixel edges + junctions)
   │
   ├─► (Primary AI Interpreter — Gemini Vision)
   │     1. analyzeVision (AnalysisProviderSchema: intent, scale, dimensions, missingInfo, sources)
   │     2. readLayout() (Enriched WireLayout: walls, ovals, openings, stairs, columns, excludedZones, subPlans)
   │     3. [Conditional if LayoutIssues: open_end / no_rooms / unnamed_room]
   │        reviewCall() → applyReview() (1-round red-line visual self-correction)
   │
   ├─► (Deterministic Alignment & Topology — Zero AI Invention)
   │     • Bounded pixel-snap of AI wall endpoints to nearby high-conf OpenCV wallGraph edges (outside excludedZones)
   │     • planLayout() → joinWalls() → @pascal-app/core extractRooms() → label assignment → LayoutIssues
   │     • elementsFromLayout() → buildSketchModel() (preserves confirmed provenance)
   │
   └─► (Canonical Geometry & Verification)
         • buildingFromSketch() → Geometry (proportional unless calibrated scale/dimension confirmed)
         • validateGeometry() + inspectModel()
         • Auto-resolve minor near-axis/junction gaps; escalate conflicts, missing scale, & ambiguous stairs to user Questions
```

---

## 2. Phased Implementation Plan

### Phase 1: Schema & Prompt Enrichment (Backward-Compatible)
- **Files:** `src/lib/vision/layout-schema.ts`, `src/lib/gemini/layout.ts`, `src/lib/vision/requests.ts`.
- **Work:**
  - Add optional fields to `WireLayout` and `PlanLayout`: wall `role`/`confidence`/`provenance`/`thicknessPx`, opening `swing`/`tag`, stair `direction`/`treadCount`, `columns`, `excludedZones`, and multi-plan `subPlans`.
  - Update `PROMPT` in `src/lib/gemini/layout.ts` to instruct Gemini to populate `excludedZones` (furniture, kitchen counters, ceiling coffers, inset sheet borders, dimension chains) and `subPlans` for multi-plan sheets.
  - Keep all new fields optional so existing `PlanLayout` tests and saved sessions remain 100% compatible.

### Phase 2: Wire `reviewCall()` & Supporting `wallGraph` Alignment
- **Files:** `src/lib/gemini/vision.ts`, `src/lib/vision/layout.ts`.
- **Work:**
  - In `withRecognition()`, when `planLayout()` produces `no_rooms` or `open_end` issues (and `remaining` budget allows), invoke `reviewCall()` + `applyReview()` automatically once before falling back to label-by-label recognition.
  - Add a deterministic, bounded `alignWallsToPixelEvidence(reading, wallGraph, excludedZones)` helper in `layout.ts`: only snaps an AI wall endpoint to an OpenCV `wallGraph` edge if within `1.5% minDim`, aligned within `5°`, and **not** inside an AI-declared `excludedZones` (preventing kitchen counters, coffers, or borders from pulling AI walls).

### Phase 3: Multi-Plan Sheet & Builder Integration
- **Files:** `src/lib/vision/sketch-model.ts`, `src/lib/geometry/building.ts`.
- **Work:**
  - When `PlanLayout.subPlans` identifies multiple floor plans on a single sheet (`ramsey-house.png`), map each `subPlan` to its declared `level` in `SketchModel` / `buildingFromSketch` rather than merging two floors into one footprint or dropping the second plan.
  - Pass AI-observed wall `role` and `thicknessPx` (when `scale.present` calibrates pixels to meters) to `buildingFromSketch()` while keeping `0.23 m` as a clearly logged assumption when uncalibrated.

### Phase 4: Offline Fixture Replay & Regression Gate
- **Work:**
  - Capture offline golden `WireLayout` / `Analysis` fixtures for `synthetic-12x8`, `complex-house`, `tower-house`, and `ramsey-house` (zero live API calls in CI).
  - Verify `validateGeometry()` passes with `0` errors, `preservesReferenceGeometry()` protects confirmed rooms/walls, and existing Playwright & Vitest suites remain green.
