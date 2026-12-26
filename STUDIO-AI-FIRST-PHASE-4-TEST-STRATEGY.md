# STUDIO — AI-First Phase 4 Offline & Evaluation Test Strategy

**Date:** 2026-12-24  
**Budget:** `$0.00` for offline CI suites; live Gemini tests gated separately behind explicit owner approval.

---

## 1. Test Tiers & Coverage Matrix

| Tier | Target Suite | Required Test Cases | Measurable Acceptance Criteria |
|---|---|---|---|
| **1. Schema Tests** | `ai-first-phase4-schema.test.ts` | • `LayoutSubPlan` with `drawingKind`, `floorRank`, `buildingId`, `scaleNote`<br>• `CrossFloorLink` with `toSubPlanId: null` when destination absent<br>• Legacy Phase 1–3 payloads without new fields | 100% parse pass on legacy & extended payloads; invalid `drawingKind` or `"confirmed"` wire provenance rejected. |
| **2. Recognition Contract & Budget Tests** | `ai-first-phase4-recognition.test.ts` | • Single-plan sheet (`subPlans.length <= 1`) takes unchanged Phase 1–3 path<br>• 2-plan sheet crops 2 independent local contexts (`sharp`)<br>• Elevations/schedules (`drawingKind !== "floor_plan"`) skipped<br>• Phase 2 `reviewBudgetRemaining = 1` enforced across all sub-plans<br>• Missing/duplicated floor labels trigger clarification, not guessed order | `0` cross-plan wall leaks; review calls `<= 1` per recognition operation; `0` non-plan geometries created. |
| **3. Geometry Isolation & Transform Tests** | `ai-first-phase4-geometry.test.ts` | • Sheet ↔ local `[0..1]` affine transform accuracy<br>• Overlapping AABB neighbor `excludedZones` block Phase 3 snap & `applyReview`<br>• `buildingFromSketch()` places 1F (`base=0`) & 2F (`base=storey`) on separate `levels`<br>• Openings & stairs stay scoped to their own `(source, subPlanId)`<br>• Confirmed elements preserved | `validateGeometry().errors === []`; `0` walls of 2F appear at `base === 0`; `0` openings bound to wrong floor. |
| **4. Fixture Replay Tests (Offline)** | `ai-first-phase4-fixtures.test.ts` | • **`ramsey-house.png`:** Mocked `WireLayout` sub-plans (1F + 2F + Door Schedule excluded) + real `processOpenCV()` transformed into each crop<br>• **`synthetic-12x8`, `complex-house`, `tower-house`:** Single-plan backward compatibility | `ramsey-house` builds 2 stacked `levels` with `validateGeometry().errors === []`; single-plan metrics identical to Phase 3 baseline. |
| **5. Live Gemini Evaluation (Owner-Gated)** | Separate manual eval | • Live Gemini run on `ramsey-house.png` under explicit spending cap | Must not invent dimensions, must separate 1F/2F, must exclude `DOOR SCHEDULE` and HABS border. *(Not run without approval.)* |

---

## 2. Non-Regression Gate

Every Phase 4 PR must keep **100% green**:
- `tests/unit/vision/ai-first-phase1.test.ts`
- `tests/unit/vision/ai-first-phase2.test.ts`
- `tests/unit/vision/ai-first-phase3.test.ts`
- `tests/unit/vision/layout.test.ts`, `sketch-model.test.ts`, `building.test.ts`, `analyze-route.test.ts`, `real-floor-plans.test.ts`
- `tests/unit/geometry/verify.test.ts`, `components.test.ts`
- `npx tsc --noEmit` (`EXIT_TSC=0`) & `npx eslint` (`0` errors, `0` warnings)
