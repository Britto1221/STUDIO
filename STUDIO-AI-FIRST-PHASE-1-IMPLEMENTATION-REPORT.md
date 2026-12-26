# STUDIO — AI-First Architectural Understanding: Phase 1 Implementation Report

**Final Decision:** **`PHASE 1 IMPLEMENTED AND VALIDATED`**  
**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**AI API Spend:** `$0.00` (offline implementation & validation only; zero live Gemini/OpenAI calls)

---

## 1. Scope & Modified Files

Implemented **strictly Phase 1** (schema enrichment, normalization/validation, Gemini prompt improvements, and offline tests), leaving Phase 2 (`reviewCall()` wiring), Phase 3 (pixel-snap alignment & `buildingFromSketch` thickness), and Phase 4 (multi-plan orchestration) untouched:

| File | Status | Changes |
|---|---|---|
| [layout-schema.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-schema.ts) | Modified | Added optional backward-compatible fields: `LayoutConfidence`, `LayoutProvenance`, `LayoutWallRole`, `LayoutExcludedKind`, `LayoutExcludedZone`, `LayoutColumn`, `LayoutSubPlan`; optional `role`/`thicknessPx`/`confidence`/`provenance`/`boundaryPair` on walls; `swing`/`tag`/`confidence`/`provenance` on openings; `direction`/`treadCount`/`landings`/`fromLevel`/`toLevel`/`confidence`/`provenance` on stairs; optional `columns`, `excludedZones`, `subPlans` on `LayoutReading` and `PlanLayout`. |
| [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts) | Modified | Extended `WireLayout` (`0..1000` grid, `.finite()` coordinate validation), implemented `normalizeProvenance()` (rejecting `"confirmed"` from raw AI and downgrading `confidence === "low"` + `"observed"` → `"inferred"`) and `normalizeBox()` (dropping zero/negative area boxes), and enriched `SYSTEM` + `PROMPT` with wall roles, measurable `thicknessPx`, `excludedZones`, `columns`, stair metadata, `subPlans`, and anti-invention rules. |
| [layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts) | Modified | Preserved `columns`, `excludedZones`, and `subPlans` in `planLayout()` without altering `joinWalls()`, room extraction, or `LayoutIssue` behavior. |
| [prompts.ts](file:///c:/prompt-enhancer/src/lib/gemini/prompts.ts) | Modified | Reinforced `FLOOR_PLAN_SYSTEM` to forbid converting unclear `region` bounding boxes into fabricated `shape` polygons (`shape: null` + `uncertainty`), separate `observed` vs `inferred` provenance, and exclude furniture, counters, ceiling coffers, borders, and dimension chains from walls. |
| [ai-first-phase1.test.ts](file:///c:/prompt-enhancer/tests/unit/vision/ai-first-phase1.test.ts) | Created | Offline regression suite (6/6 passing) covering legacy compatibility, extended schema parsing, provenance enforcement, coordinate clamping/NaN rejection, missing `shape: null` safety (`luna-single-request-live-2`), `buildingFromSketch` + `validateGeometry` compatibility, and prompt assertions. |

---

## 2. Geometry & Safety Guarantees Preserved

- **100% Backward Compatibility:** Legacy `WireLayout`, `LayoutReading`, and `PlanLayout` payloads without any new optional fields parse identically (`layout.test.ts` 15/15 passed).
- **No Bounding-Box-to-Polygon Fabrication:** Verified against captured `luna-single-request-live-2` output that `elements` with `region` and `shape: null` do not fabricate polygons (`buildSketchModel()` returns `null`).
- **Provenance Integrity:** Raw AI wire responses cannot emit `"confirmed"`, and `confidence: "low"` + `provenance: "observed"` is deterministically downgraded to `"inferred"`.
- **Canonical Geometry & Validation Unchanged:** `buildingFromSketch()` and `validateGeometry()` were not weakened and pass with `0` errors on extended `PlanLayout` inputs.

---

## 3. Verification Summary

- **Vitest (`--maxWorkers=1`):** **8 test files passed, 155/155 tests passed** (`22.44s`, `EXIT_VITEST=0`).
- **TypeScript (`npx tsc --noEmit`):** **0 errors** (`EXIT_TSC=0`).
- **ESLint:** **0 errors, 0 warnings** (`EXIT_LINT=0`).
