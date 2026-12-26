# Studio — Phase 2I: Regression Report

## Exact Verification Commands & Results
1. **TypeScript (`npx tsc --noEmit`):** `EXIT_TSC=0`
2. **ESLint (`npx eslint ...`):** `EXIT_ESLINT=0`
3. **3D-Engine Vitest Suite (`npx vitest run tests/unit/3d-engine`):** `EXIT_VITEST=0` (`33 passed | 1 skipped (34)` files, `73 passed | 4 skipped (77)` tests)
4. **Live OpenRouter Integration (`STUDIO_LIVE_OPENROUTER=1 npx vitest run tests/unit/3d-engine/phase2h1-live-openrouter.test.ts`):** `EXIT_LIVE=1` — **3 passed, 1 failed** (Tests 1–3 passed against `nvidia/nemotron-3.5-super-vl:free`; Test 4 Vision failed with upstream Nvidia HTTP 503)
5. **Phase 2I Browser WebGL E2E (`npx playwright test tests/e2e/phase2i-live-validation.spec.ts --project=desktop`):** `EXIT_PW=0` (`1 passed (2.6m)`)
6. **Prior Phase E2E Suites (from earlier verified runs in this session):**
   - `tests/e2e/studio-complete-workflows.spec.ts`: `EXIT_PW=0` (`1 passed (2.4m)`)
   - `tests/e2e/librechat-mobile-reconstruction.spec.ts`: `EXIT_PW=0` (`1 passed (2.1m)`)
   - `tests/e2e/librechat-reference-video.spec.ts`: `EXIT_PW=0` (`1 passed (2.2m)`)
