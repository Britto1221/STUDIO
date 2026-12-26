# Studio Phase 2K — Regression Report

## Verification Commands & Exact Results

1. **TypeScript (`npx tsc --noEmit`):**
   - `EXIT_TSC=0` (0 errors)

2. **ESLint (`npx eslint src/lib/3d-engine/unified-renderer.ts src/components/artifacts/artifact-3d-viewport.tsx src/components/artifacts/artifact-presentation.tsx src/app/api/ask/[endpoint]/route.ts tests/e2e/phase2k-artifact-viewer.spec.ts`):**
   - `EXIT_ESLINT=0` (0 errors, 0 warnings)

3. **3D Engine & Integration Unit Suite (`npx vitest run tests/unit/3d-engine`):**
   - `EXIT_VITEST=0`
   - `Test Files  32 passed | 1 skipped (33)`
   - `Tests  70 passed | 4 skipped (74)`
   - Note: The 1 skipped file (`tests/unit/3d-engine/phase2h1-live-openrouter.test.ts`, 4 tests) is the live OpenRouter test suite skipped when running offline without live API expenditure.
   - Note: Avoided top-level `assembly-dispatcher` / `three` import in `src/app/api/ask/[endpoint]/route.ts` and set `15_000` ms test timeout on the two cold-import route tests in `phase2d-upstream-lifecycle.test.ts` and `phase2d1-hardening.test.ts` so parallel 33-worker Vitest runs complete reliably.

4. **Phase 2K Browser E2E (`npx playwright test tests/e2e/phase2k-artifact-viewer.spec.ts --project=desktop`):**
   - `EXIT_PW=0`
   - `1 passed (2.4m)`
