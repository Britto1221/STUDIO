# STUDIO — PHASE 2G REGRESSION REPORT

## 1. Exact Regression Results
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint` on Phase 2G files (`route.ts`, `artifact-presentation.tsx`, `phase44`, `phase43`, `phase2g`, `phase2d`, `phase2d1`): `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` (**31 test files passed, 68 tests passed, 0 failed, 0 skipped**)
- `npx playwright test tests/e2e/phase2g-ai-to-3d.spec.ts tests/e2e/phase44-ai-to-3d.spec.ts tests/e2e/phase43-workspace-3d.spec.ts tests/e2e/phase42-webgl-vehicle.spec.ts tests/e2e/librechat-fe-studio.spec.ts --project=desktop`: `EXIT_PW=0` (**5 passed, 0 failed, 0 skipped**)
