# Studio — Responsive Visual Regression Report

## Playwright Visual & Behavioral Suite: `tests/e2e/librechat-mobile-reconstruction.spec.ts`
- Command: `npx playwright test tests/e2e/librechat-mobile-reconstruction.spec.ts --project=desktop`
- Exit Code: `EXIT_PW=0` (`1 passed (2.1m)`)

## Viewports & Assertions Verified
- `390×844` (Mobile): landing, drawer closed (`aria-hidden="true"`), drawer open (7-item nav order, `ZU` avatar), Projects empty & populated (`Timber Pavilion Study`), Artifacts, Settings.
- `430×932` (Mobile): zero horizontal overflow (`scrollWidth - clientWidth <= 1`).
- `710×1536` (Reference): drawer open width measured `450px–480px` (`~66%` of `710px`, `02b-reference-710-drawer-open.png`).
- `768×1024` (Tablet): Projects in light & dark modes (`08-tablet-768-projects-light.png`, `09-tablet-768-projects-dark.png`).
- `1440×900` & `1920×1080` (Desktop): landing, drawer, chat-to-artifact preview card -> embedded 6-view architectural viewer (`12-desktop-1440-artifact-viewer.png`), zero overflow.

## Other Regression Gates
- `npm run build` (WSL2 LibreChat client): `EXIT_LC_BUILD=0` (`5236 modules transformed`)
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint tests/e2e/librechat-mobile-reconstruction.spec.ts`: `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` (`33 passed | 1 skipped (34)` files, `73 passed | 4 skipped (77)` tests)
