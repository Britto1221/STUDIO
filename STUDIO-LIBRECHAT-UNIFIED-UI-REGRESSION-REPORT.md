# Studio — LibreChat Unified UI Regression Report

## Verification Commands & Observed Results

1. **LibreChat Production Frontend Build (WSL2 `npm run build`):**
   - `EXIT_LC_BUILD=0` (`5236 modules transformed`)
2. **TypeScript (`npx tsc --noEmit`):**
   - `EXIT_TSC=0`
3. **ESLint (`npx eslint ...` on modified/created Next.js, API, proxy, config, and test files):**
   - `EXIT_ESLINT=0`
4. **3D Engine & Integration Unit Suite (`npx vitest run tests/unit/3d-engine`):**
   - `EXIT_VITEST=0` (`33 passed | 1 skipped (34)` files, `73 passed | 4 skipped (77)` tests; `phase2h1-live-openrouter.test.ts` skipped offline)
5. **Unified LibreChat UI Browser E2E (`npx playwright test tests/e2e/librechat-unified-ui.spec.ts --project=desktop`):**
   - `EXIT_PW=0` (`1 passed (4.2m)`)
6. **Architectural Presentation Multi-View E2E (`npx playwright test tests/e2e/architectural-presentation.spec.ts --project=desktop`):**
   - `EXIT_PW=0` (`1 passed (2.2m)`)
