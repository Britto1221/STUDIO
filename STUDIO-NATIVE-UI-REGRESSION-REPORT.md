# Studio — Native UI Regression Report

## Verification Commands & Exact Results

1. **LibreChat Vite Production Build (WSL2 `npm run build` in `~/lc-wsl/client`):**
   - `EXIT_LC_BUILD=0` (`5236 modules transformed`)
2. **TypeScript (`npx tsc --noEmit`):**
   - `EXIT_TSC=0`
3. **ESLint (`npx eslint src/app/api/librechat-fe/config/route.ts tests/e2e/librechat-unified-ui.spec.ts`):**
   - `EXIT_ESLINT=0`
4. **Vitest (`npx vitest run tests/unit/3d-engine`):**
   - `EXIT_VITEST=0` (`33 passed | 1 skipped (34)` files, `73 passed | 4 skipped (77)` tests; `phase2h1-live-openrouter.test.ts` skipped offline)
5. **Playwright (`npx playwright test tests/e2e/librechat-unified-ui.spec.ts --project=desktop`):**
   - `EXIT_PW=0` (`1 passed (2.2m)`)
   - Verified native welcome on desktop & mobile, chat-to-artifact preview card, embedded 6-view architectural viewer (`3D`, `Plan`, `Section`), project creation & reload persistence, creations, references, settings persistence, tablet dark theme (`768×1024`), and mobile drawer open/close (`390×844`).
