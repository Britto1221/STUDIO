# STUDIO — Phase 4A Implementation Report: Sheet-Level Multi-Plan Recognition

**Final Recommendation:** **`PHASE 4A IMPLEMENTED AND VALIDATED`**  
**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**AI API Spend:** `$0.00` (offline validation only)

---

## 1. Schema Changes

Extended `LayoutSubPlan` in [layout-schema.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-schema.ts) and `WireLayout.subPlans` in [layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts) while keeping all new fields optional for 100% Phases 1–3 backward compatibility:

- `drawingKind?: "floor_plan" | "elevation" | "section" | "schedule" | "detail" | "legend" | "other"` — separates eligible floor plans from non-plan drawings.
- `floorRank?: number | null` — integer (`-5..30`) only when explicitly supported by drawing evidence.
- `buildingId?: string` — identifies separate buildings, wings, or residential units.
- `confidence?: "high" | "medium" | "low"` and `provenance?: "observed" | "inferred"` — normalized via `normalizeProvenance()` (rejects `"confirmed"` from raw AI; downgrades `low`+`observed` to `"inferred"`).
- `missingInformation?: string[]` — records unreadable labels, ambiguities, or duplicate-ID disambiguation.
- **Degenerate/Duplicate Guards:** `LayoutSubPlan.region` enforces `w > 0 && h > 0`; `toLayoutReading()` drops degenerate boxes via `normalizeBox()` and deterministically disambiguates duplicate `subPlans` IDs (`${id}-2`).

---

## 2. Prompt & Recognition Flow Changes

- **Prompts ([layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts), [prompts.ts](file:///c:/prompt-enhancer/src/lib/gemini/prompts.ts)):** Instruct Gemini to inspect the full sheet before populating `subPlans`, classify `drawingKind`, read visible floor titles without inferring `floorRank` from position alone or inventing unreadable labels, keep overlapping plans separate, and avoid treating schedules/elevations/sections as `floor_plan`.
- **Flow Integration ([vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts), [layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts)):**
  - Single-plan sheets (`floorSubPlans.length <= 1`) preserve the exact Phases 1–3 path unchanged (including Phase 3 pixel snapping).
  - Fixed `readingOf()` in [layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts) so `columns`, `excludedZones`, `subPlans`, and wall metadata survive Phase 3 pixel-snap re-layout.
  - Multi-plan sheets (`floorSubPlans.length > 1`) preserve all `subPlans` on `PlanLayout`, **skip** Phase 3 full-sheet pixel snapping (preventing cross-plan OpenCV alignment), and record `"Multi-plan sheet detected (...); independent sub-plan extraction is deferred to Phase 4B."`
  - Non-floor-plan-only sheets record `"No floor_plan regions detected on sheet (...); geometry not constructed from non-plan drawings."`
- **Review Budget Preserved:** Phase 2's operation-level `reviewBudgetRemaining = 1` remains strictly capped at **1** automatic review per uploaded-sheet recognition operation regardless of `subPlans.length`.

---

## 3. Verification & Deferred Phase 4B Dependencies

- **Vitest (`--maxWorkers=1`):** **12 test files passed, 182/182 tests passed** (`39.27s`, `EXIT_VITEST=0`).
- **TypeScript (`npx tsc --noEmit`):** **0 errors** (`EXIT_TSC=0`).
- **ESLint:** **0 errors, 0 warnings** (`EXIT_LINT=0`).
- **Deferred to Phase 4B+:** `sharp` sub-plan cropping, neighbor `excludedZones` injection for overlapping AABBs, per-crop `readLayout()` + local `snapLayoutToEvidence()`, and multi-floor `buildingFromSketch()` stacking.
