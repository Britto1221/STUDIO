# Studio — Reference Visual Regression Report

## Test Suite: `tests/e2e/librechat-reference-video.spec.ts`

- Command: `npx playwright test tests/e2e/librechat-reference-video.spec.ts --project=desktop`
- Exit Code: `EXIT_PW=0` (`1 passed (2.2m)`)
- Viewports Tested: `390×844`, `430×932`, `768×1024`, `1440×900`

## Captured Screenshots (`test-results/librechat-reference-video/`)
- `desktop-1440-welcome.png`
- `desktop-1440-provider-open.png`
- `desktop-1440-model-open.png`
- `desktop-1440-composer-empty.png`
- `desktop-1440-composer-text.png`
- `desktop-1440-conversation.png`
- `desktop-1440-projects.png`
- `tablet-768-projects.png`
- `mobile-430-drawer-closed.png`, `mobile-430-drawer-open.png`, `mobile-430-projects.png`
- `mobile-390-drawer-closed.png`, `mobile-390-drawer-open.png`, `mobile-390-projects.png`

## Regression Checks
- `npm run build` (WSL2 LibreChat client): `EXIT_LC_BUILD=0` (`5236 modules transformed`)
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint ...`: `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` (`33 passed | 1 skipped (34)` files, `73 passed | 4 skipped (77)` tests; `phase2h1-live-openrouter.test.ts` skipped offline)
