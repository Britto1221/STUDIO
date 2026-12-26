# STUDIO — AI-First Architectural Understanding: Phase 4 Investigation Report

**Final Recommendation:** **`PHASE 4 ARCHITECTURE APPROVED FOR IMPLEMENTATION`** *(conditioned on completing the schema, isolation, and budget gates defined in the accompanying Phase 4 deliverables)*  
**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Production `src/` Changes:** None (`0` — investigation and architecture design only)  
**AI API Spend:** `$0.00`

---

## 1. Current Architecture & Reusable Functionality

Inspection of [building.ts](file:///c:/prompt-enhancer/src/lib/geometry/building.ts), [vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts), [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts), [layout-schema.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-schema.ts), [sketch-model.ts](file:///c:/prompt-enhancer/src/lib/vision/sketch-model.ts), [pixel-snap.ts](file:///c:/prompt-enhancer/src/lib/vision/pixel-snap.ts), and [allocation.ts](file:///c:/prompt-enhancer/src/lib/vision/allocation.ts) confirms:

- **Reusable Core:**
  - `buildingFromSketch()` already builds multi-storey `Geometry` (`levels`, `levelRank()`, `slabs`, `walls` with `base: level.base, levelId`, `stairs`, `planRegistrations`) when separate floors arrive as distinct `PlanLayout` / `SketchSpace` sources.
  - `readLayout()`, `reviewCall()` / `applyReview()` (with Phase 2's operation-level 1-review budget), `planLayout()` (`joinWalls()` + `@pascal-app/core` `extractRooms()`), `snapLayoutToEvidence()` (Phase 3), and `validateGeometry()` are modular and operate cleanly per `PlanLayout`.
  - `sharp` is already a server dependency in `src/lib/gemini/layout.ts`, enabling deterministic sub-plan image cropping without new packages.

---

## 2. Confirmed Limitations for Multi-Plan Sheets

1. **One `PlanLayout` per Uploaded Image:** `withRecognition()` calls `readLayout()` once per `imageIndex` and passes the whole sheet. On a multi-plan sheet like `ramsey-house.png` (`640×522`, containing both `FIRST FLOOR PLAN` and `SECOND FLOOR PLAN`), Gemini is currently told to trace only *"the primary floor plan"*, dropping the second storey—or if both are traced together, `buildingFromSketch()` places both floors on the same `level` (`base = 0`) side-by-side instead of stacking them.
2. **Minimal Phase 1 `subPlans` Schema:** `LayoutSubPlan` currently has only `{ id, level, region, confidence }`, lacking `drawingKind` (to separate `floor_plan` from `elevation`/`section`/`schedule`/`detail`), `floorRank`, `buildingId`, `parentPlanId`, `crossFloorLinks`, and sub-plan coordinate mapping metadata.
3. **Overlapping Sub-Plan Bounding Boxes (`ramsey-house.png`):** On `ramsey-house.png`, `SECOND FLOOR PLAN` (`x≈0.11..0.69, y≈0.05..0.54`) and `FIRST FLOOR PLAN` (`x≈0.37..0.95, y≈0.36..0.88`) have overlapping axis-aligned bounding boxes (AABBs) in the central diagonal gap (`x≈0.37..0.69, y≈0.36..0.54`). Naive AABB cropping without neighbor-region `excludedZones` masking risks leaking corner/wing walls from the adjacent plan.
4. **No Cross-Plan Registration Across Cropped Regions:** Cropping sub-plans into local `[0..1]` frames requires a deterministic transform back to sheet coordinates (`sheetBox`) and explicit/user-confirmed landmark or stair registration before stacking storeys—otherwise two floors cannot be aligned safely.
5. **Single `LocalEvidence` Payload (`index === 0`):** Phase 3's `snapLayoutToEvidence()` only receives `LocalEvidence` for the full uploaded image (`index === 0`), not per-crop Stage A/B coordinates.

---

## 3. Proposed Phase 4 Architecture Summary

1. **Sheet-Level Triage (Gemini):** Gemini performs one sheet-level discovery pass (or enriched `Analysis` pass) identifying all distinct drawing regions (`floor_plan`, `elevation`, `section`, `schedule`, `legend`, `detail`, `site_plan`), their `subPlanId`, `level` label, `floorRank`, `buildingId` (`"main"` vs `"wing"` / `"unit-a"`), `region` box, and `uncertainty`.
2. **Deterministic Crop & Isolation:** Each validated `floor_plan` sub-plan is cropped via `sharp` into a **sub-plan local context** (`[0..1]` local coordinates), with any overlapping neighbor `subPlan` regions automatically injected as `excludedZones` (`sheet_border` / `other`, `confidence: "high"`) so neighbor walls cannot leak in.
3. **Independent Per-Plan Recognition & Geometry:** Each sub-plan runs `readLayout()` → `planLayout()` → `elementsFromLayout()` independently in its own local frame, preserving Phase 2's 1-review operation budget (prioritizing the primary/most-ambiguous plan) and Phase 3's fail-closed pixel-snap (transforming `LocalEvidence` lines into sub-plan local coordinates only when geometrically valid).
4. **Multi-Floor Assembly & Cross-Floor Links:** Each sub-plan maps to its own `level` (`levelRank`) in `SketchModel` / `buildingFromSketch()`, using only observed landmarks (`planRegistrations`) or user-confirmed alignment. Cross-floor links (stairs, elevators, voids, continuing structural walls/columns) are recorded explicitly with `observed` vs `inferred` vs `missing` provenance—never fabricated.
5. **Single-Plan Backward Compatibility:** When a sheet has `0` or `1` `floor_plan` `subPlans`, the pipeline executes the exact existing Phases 1–3 single-plan path unchanged (`synthetic-12x8`, `complex-house`, `tower-house` unaffected).

---

## 4. Risks, Dependencies & Recommended Implementation Sequence

- **Risks:** Recognition call budget (`RECOGNITION_BUDGET.maxCalls`) limits how many sub-plans can receive full layout + review passes on dense sheets; overlapping AABBs on angled/stepped sheets (`ramsey-house.png`) require neighbor `excludedZones` masking; missing floor labels must trigger clarification rather than guessing `Ground` vs `First`.
- **Sequence:** (4A) Schema & coordinate-transform helpers → (4B) Deterministic `sharp` sub-plan crop + neighbor `excludedZones` isolation → (4C) `withRecognition()` multi-plan orchestration + `buildingFromSketch()` virtual-source wiring → (4D) Offline fixture & `ramsey-house.png` regression suite.
