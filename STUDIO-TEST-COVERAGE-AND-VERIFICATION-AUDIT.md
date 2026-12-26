# Studio — Test Coverage and Verification Audit

## Test Inventory
- **Unit / Integration / Eval Suites (`tests/unit/`):** **175 `*.test.*` files** (`tests/unit/3d-engine/` has 34 files: 33 offline passed, 73 tests passed; 1 live file `phase2h1-live-openrouter.test.ts` with 4 tests skipped offline).
- **Playwright E2E Specs (`tests/e2e/`):** **34 `*.spec.ts` files** running against `synthetic-server.mjs` (`.next-synthetic` + in-memory/local Supabase mock) or live when `E2E_LIVE=1`.

## Latest Observed Test Runs
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint` (modified files): `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` (`33 passed | 1 skipped (34)`, `73 passed | 4 skipped (77)`)
- `STUDIO_LIVE_OPENROUTER=1 npx vitest run tests/unit/3d-engine/phase2h1-live-openrouter.test.ts`: `EXIT_LIVE=1` (Tests 1–3 passed; Test 4 Vision failed with upstream Nvidia HTTP 503)
- `tests/e2e/phase2i-live-validation.spec.ts`: `EXIT_PW=0` (`1 passed`)
- `tests/e2e/studio-complete-workflows.spec.ts`: `EXIT_PW=0` (`1 passed`)
- `tests/e2e/librechat-mobile-reconstruction.spec.ts`: `EXIT_PW=0` (`1 passed`)
- `tests/e2e/librechat-reference-video.spec.ts`: `EXIT_PW=0` (`1 passed`)
- `tests/e2e/architectural-presentation.spec.ts`: `EXIT_PW=0` (`1 passed`)

## Coverage Gaps
- Live multimodal Vision (`phase2h1-live-openrouter.test.ts` Test 4) blocked by upstream Nvidia HTTP 503.
- Remote Supabase CLI migration/RLS and Railway staging deployment untested due to missing remote tokens.
- Legacy E2E specs (`studio.spec.ts`, `chat-shell.spec.ts`, etc.) were not re-run in this audit.
