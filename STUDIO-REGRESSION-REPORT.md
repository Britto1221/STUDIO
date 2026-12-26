# Studio Regression Report

| Check | Command | Result | Scope / Notes |
| --- | --- | --- | --- |
| **LibreChat Frontend Build (WSL2)** | `cd ~/lc-wsl/client && npm run build` | **PASS** (`EXIT_LC_BUILD=0`) | 5,236 modules transformed; copied to `vendor/librechat/client/dist/` |
| **TypeScript** | `npx tsc --noEmit` | **PASS** (`EXIT_TSC=0`) | Zero type errors |
| **ESLint** | `npx eslint src/lib/openrouter/usage-accounting.ts src/app/api/librechat-fe/usage/route.ts src/app/api/ask/[endpoint]/route.ts tests/unit/3d-engine/usage-accounting.test.ts` | **PASS** (`EXIT_ESLINT=0`) | Zero lint errors on modified files |
| **Unit & Integration Suite** | `npx vitest run tests/unit/3d-engine` | **PASS** (`EXIT_VITEST=0`) | 34 files passed, 75 tests passed; 1 file (`phase2h1-live-openrouter.test.ts`, 4 tests) skipped |
| **Playwright E2E (Simplified Scope)** | `npx playwright test tests/e2e/studio-simplified-scope.spec.ts --project=desktop` | **PASS** (`EXIT_PW_SIMPLIFIED=0`) | 1 passed (1.9m); verified simplified sidebar, AI Usage Dashboard, removed routes, desktop/mobile overflow, and live OpenRouter/usage check |
