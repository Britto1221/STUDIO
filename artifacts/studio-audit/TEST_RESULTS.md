# Studio Audit — Test Results

Date: 2027-01-02 (local synthetic/live runs)  
Branch: `poc/architectural-engine`  
Baseline HEAD: `b94913d75`

## Summary

| Suite | Result |
| --- | --- |
| TypeScript typecheck (`npx tsc --noEmit`) | Pass (exit 0) |
| ESLint on changed files | Pass (0 errors) |
| Production build (`npm run build`) | Pass (exit 0; warning only) |
| Targeted unit tests | 29 files / 165 passed |
| Full unit suite (`npm test`) | 1751 passed / 12 failed / 14 skipped (1777 total) |
| Playwright acceptance (2 tests) | 2 passed / 2 total |
| Live provider probes | 7 passed / 7 total (423 tokens; OpenRouter $0) |

## Full unit suite

- 6 failed files / 250 passed / 7 skipped (263 files)
- 12 failed tests / 1751 passed / 14 skipped (1777 tests)
- Duration: ~413s

The 12 failures are pre-existing baseline failures across these files:

- `tests/unit/3d-engine/phase14-offline-pipeline.test.ts` — 1 failure
- `tests/unit/3d-engine/phase2c-librechat-adapters.test.ts` — 1 failure
- `tests/unit/3d-engine/phase2d2-durable-preferences.test.ts` — 1 failure
- `tests/unit/3d-engine/workflow-gh-failure-recovery.test.ts` — 7 failures
- `tests/unit/context-engine/context-engine-integrity.test.ts` — 1 failure
- `tests/unit/openrouter/model-config-integrity.test.ts` — 1 failure

All six files also failed in the pre-change baseline; no new failures were introduced by the
Stage 2/3 changes. They are not repaired in this pass.

## Playwright acceptance

`tests/e2e/studio-audit-acceptance.spec.ts --project=desktop`

1. `uploads and round-trips every required format through authenticated Storage` — passed (~48–53s)
2. `Phase 5 acceptance project studio-3d-acceptance — Two-Storey Residential House program to Three.js render` — passed (~3.3–7.4s of test work; full test ~6–7m including synthetic server startup)

Final Phase 5 evidence:

- v1: 2 floors, 358426 canvas bytes, render ready.
- v2: 3 floors, 3 geometry levels, 399234 canvas bytes, differs from v1, current revision.
- Revisions: v2 (current) → v1 only; no stray v3.
- `pageErrors: []`.
- Screenshots: `artifacts/studio-audit/screenshots/acceptance-{project,v1-threejs,v1-canvas,v1-plan,v1-rooms,v2-threejs,v2-canvas,chat}.png`.

## Live probes

`tests/eval/studio-audit-live.test.ts` (`VITEST_EVAL=1 STUDIO_LIVE_EVAL=1`): 7/7 passed,
423 observed tokens, OpenRouter free model cost $0. Evidence:
`artifacts/studio-audit/evidence/live-api-results.json`.

## Notes

- Synthetic Playwright config: default `E2E_LIVE != 1` uses ports 48330/48329, one worker, report
  dir `test-results/phase-3c1-baseline`. Set `E2E_LIVE=1` only for live-provider runs.
- The upload-format migration is present but may need production application/verification; the live
  bucket MIME behavior was not changed without approval.
- No Vercel deployment is claimed from build/push alone.