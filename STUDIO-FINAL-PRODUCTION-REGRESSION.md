# Studio Final Production Regression

| Suite / Check | Command | Status | Actual Result |
| --- | --- | --- | --- |
| **TypeScript** | `npx tsc --noEmit` | **PASS** | `EXIT_TSC=0` |
| **ESLint (modified files)** | `npx eslint ...` | **PASS** | `EXIT_ESLINT=0` |
| **Full `tests/unit/` Vitest** | `npx vitest run` | **PARTIAL (Legacy failures)** | `165` files passed, `13` failed, `3` skipped (`1348` passed, `40` failed, `6` skipped) — all `3d-engine/` non-live tests passed; failures are in pre-existing legacy `vision/*`, `chat/*`, and `eval/*` route tests |
| **Cross-Instance Abort + Live Vision** | `STUDIO_LIVE_OPENROUTER=1 npx vitest run cross-instance-cancellation.test.ts live-vision-floorplan.test.ts` | **PASS** | `2/2` passed (`EXIT_CI_VIS=0`) |
| **Live Web Search** | `STUDIO_LIVE_OPENROUTER=1 npx vitest run live-web-search.test.ts` | **PASS** | `1/1` passed (`12966ms`, `annotations=5`) |
| **Playwright Live AI-to-3D** | `npx playwright test phase2i-live-validation.spec.ts` | **PASS** | `1/1` passed (`EXIT_PW_2I=0`) |
| **Playwright Simplified Scope** | `npx playwright test studio-simplified-scope.spec.ts` | **PASS** | `1/1` passed (`EXIT_PW_SIMPLIFIED=0`) |
| **Playwright 6-Viewport + 7-View Viewer** | `npx playwright test studio-responsive-and-viewer.spec.ts` | **PASS** | `2/2` passed (`EXIT_PW_7V=0`) |
