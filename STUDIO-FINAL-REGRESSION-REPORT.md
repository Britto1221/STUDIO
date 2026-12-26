# Studio Final Regression Report

**Timestamp:** 2026-12-26T07:11+05:30

## Retained Studio Verification
- **TypeScript (`npx tsc --noEmit`):** **PASS** (`EXIT_TSC=0`)
- **ESLint (modified files):** **PASS** (`EXIT_ESLINT=0`)
- **Retained 3D Engine + `drawing-set.test.ts` (`npx vitest run tests/unit/3d-engine tests/unit/vision/drawing-set.test.ts`):** **PASS** (`EXIT_VITEST=0`: `38` files passed, `3` live-gated files skipped; `98` tests passed, `6` skipped; `drawing-set.test.ts` passed `17/17`)
- **Playwright E2E:** `phase2i-live-validation.spec.ts` (`EXIT_PW_2I=0`), `studio-simplified-scope.spec.ts` (`EXIT_PW_SIMPLIFIED=0`), `studio-responsive-and-viewer.spec.ts` (`EXIT_PW_7V=0`).

## Full `tests/unit/` Disposition (13 Legacy Files)
Full `npx vitest run` previously recorded `165` passed, `13` failed, `3` skipped (`1,348` passed, `40` failed, `6` skipped):
- **12 `KEEP`:** `drawing-set.test.ts` (passes `17/17` standalone), `route-persistence.test.ts` (`5`), `drawing-continuation.test.ts` (`2`), `exterior-acceptance-route.test.ts` (`3`), `luna-single-adapter.test.ts` (`1`), `staged-route.test.ts` (`1`), `multi-reference-route.test.ts` (`10`), `analyze-route.test.ts` (`5`), `real-floor-plans.test.ts` (`4`), `edit-route.test.ts` (`3`), `openai-floor-plan.test.ts` (`3`), `wall-geometry-accuracy-audit.test.ts` (`1`).
- **1 `UPDATE`:** `wall-ablation-audit.test.ts` (`1`) — inline `EXP-12` ablation copy (`61` walls) diverged from evolved `wall-extraction.ts` `prodStageB` (`74` walls).
