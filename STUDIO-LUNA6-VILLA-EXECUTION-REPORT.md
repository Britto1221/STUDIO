# Studio — Luna 6 Live Scene Execution & Visual Benchmark Report

**Date:** 2026-12-24  
**Model Identifier:** `gpt-6-luna` (isolated benchmark only; Claude remains production provider)  
**Additional Live API Spend:** `$0.00` (reused the exact `ScenePlan` from `luna-probe.mjs`: `162` input, `496` output, `84` reasoning, `658` total tokens, `3,757 ms`).

---

## Stage-by-Stage Distinction

| Stage | Status | Evidence |
|---|---|---|
| **A. Live AI Generation** | **VERIFIED** | `gpt-6-luna` returned `HTTP 200`, `STATUS=completed`, 4-object `ScenePlan` (`villa`, `pool`, `trees`, `garden`). |
| **B. `ScenePlan` Validation** | **VERIFIED** | `ScenePlan.parse(LUNA6_VILLA_PLAN)` passed (`tests/unit/3d-engine/luna6-villa-execution.test.ts`). |
| **C. Actual Geometry Execution** | **PARTIAL (Canonical Villa Verified)** | Canonical `24×16 m` villa `Geometry` (glazed walls, entry door, flat roof, golden-hour lighting) passed `validateGeometry()` and `sceneManifestFromGeometry()`. Non-architectural `glb-asset` (`trees`) remains disabled in production (`RUNTIME_SUPPORTED_REPRESENTATIONS = ["canonical-geometry"]`). |
| **D. Actual Rendering** | **VERIFIED (Canonical Software Render)** | `renderModelViews(villaGeometry, ["perspective", "aerial", "human-eye"], { width: 320, height: 240 })` wrote 3 valid PNGs to `test-results/luna6-villa/villa-{perspective,aerial,human-eye}.png`. |
| **E. Visual Quality Evaluation** | **PARTIAL (Metadata/Bounds Only)** | `evaluateSceneQuality()` accepted the `SceneManifest` (`overallScore >= 0.75`); pixel-level visual critique was not run. |
| **F. Autonomous Refinement** | **VERIFIED (Offline)** | `refineManifestDefects()` preserved grounded `SceneManifest` state. |
| **G. Persistence Verification** | **VERIFIED** | `JSON.stringify` → `SceneManifest.parse` round-trip preserved all assets, transforms, and bounds. |

---

## Verification Results (Ran After Final Edit)
- `npx tsc --noEmit` → `EXIT_TSC=0`
- `npx eslint tests/unit/3d-engine/luna6-villa-execution.test.ts` → `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine/luna6-villa-execution.test.ts` → **1 file passed, 1 test passed** (`EXIT_VITEST=0`)

## Final Verdict
**CONDITIONAL PASS** — Live `gpt-6-luna` `ScenePlan` generation, canonical villa geometry construction, 3-view PNG rendering, and `SceneManifest` persistence are verified; `glb-asset` (`trees`) production rendering and pixel-level visual critique remain unverified/disabled.
