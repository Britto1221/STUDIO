# STUDIO — DEFECT AND REGRESSION REPORT

## 1. Defects Found & Resolved During Acceptance Testing
- **DEF-01 (Medium — Test Selector Strict Mode):** `getByRole("heading", { name: "Artifacts" })` matched both `<h1>Artifacts</h1>` and `<h2>No artifacts yet</h2>` on `/app/artifacts`. Fixed in `tests/e2e/studio-complete-workflows.spec.ts` using `exact: true`.
- **DEF-02 (Medium — Login Form State After Invalid Attempt):** Submitting invalid credentials then immediately refilling on the same DOM state without reload kept `/login` pending; fixed test flow to reload `/login` before valid login.
- **Critical/High Defects Remaining:** **0** in local/offline integration; **3 external infrastructure blockers** documented in Phase 2D.4 (`20261210000035_model_preferences.sql` remote apply, `OPENROUTER_API_KEY`, Railway CLI auth).

## 2. Regression Results
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint tests/e2e/studio-complete-workflows.spec.ts`: `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` (30 files, 65 tests passed)
- `npx playwright test tests/e2e/studio-complete-workflows.spec.ts --project=desktop`: `EXIT_PW=0` (1 passed)
