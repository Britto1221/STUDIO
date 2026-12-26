# STUDIO — PHASE 2H REGRESSION REPORT

## 1. Verified Local & Deterministic Results
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` (**31 test files passed, 68 tests passed, 0 failed, 0 skipped**)
- Playwright E2E (from Phase 2G, zero source edits since): `phase2g-ai-to-3d.spec.ts`, `phase44-ai-to-3d.spec.ts`, `phase43-workspace-3d.spec.ts`, `phase42-webgl-vehicle.spec.ts`, `librechat-fe-studio.spec.ts` (`EXIT_PW=0`, 5 passed).

## 2. Blocked External Suites
- Live OpenRouter inference & provider cancellation (`OPENROUTER_API_KEY=False`).
- Live remote Supabase migration & RLS (`SUPABASE_SERVICE_ROLE_KEY=False`, `SUPABASE_ACCESS_TOKEN=False`, `SUPABASE_DB_URL=False`).
- Live Railway staging E2E (`railway status` `Unauthorized`).
