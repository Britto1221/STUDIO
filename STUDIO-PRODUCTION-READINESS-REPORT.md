# Studio Production Readiness Report

**Date:** 2026-12-25  
**Branch:** `poc/architectural-engine` (HEAD `f52fd49`)  
**LibreChat Frontend:** `v0.7.7` (pinned commit `4d04904af36734f3e6703cfb61c183929f9de560`, 5,236 modules built via WSL2)

## Verification Matrix
- **Verified offline:**
  - `npx tsc --noEmit` (`EXIT_TSC=0`)
  - `npx eslint` on modified OpenRouter, usage accounting, completions handler, and test files (`EXIT_ESLINT=0`)
  - `npx vitest run tests/unit/3d-engine`: **35 passed | 1 skipped (36 files)**, **79 passed | 4 skipped (83 tests)** (`EXIT_VITEST=0`)
- **Verified live:**
  - `tests/e2e/phase2i-live-validation.spec.ts`: **1 passed** (`EXIT_PW_2I=0`) — live OpenRouter Villa & Sports Coupe generation, Chromium WebGL rendering, `v1 -> v2` refinement, reload persistence, and browser cancellation.
  - `tests/unit/3d-engine/phase2h1-live-openrouter.test.ts`: **2 passed, 2 failed** (`EXIT_LIVE_OR=1`) — Test 1 (streaming + cancellation, `1249ms`) and Test 3 (Sports Coupe ScenePlan + SceneManifest, `13504ms`) passed; Test 2 (Villa ScenePlan + refinement) printed `PHASE2H1_VILLA_OK` & `PHASE2H1_REFINE_OK` then timed out at `90000ms`; Test 4 (Vision multimodal image input) failed with external NVIDIA HTTP `503` (`content safety screening is temporarily unavailable`).
- **Blocked by external infrastructure:**
  - Remote Supabase migration push (`supabase/migrations/20261225000036_persistent_ai_usage_accounting.sql`) and live remote RLS verification require remote Supabase CLI/service credentials not executed in this workspace.
