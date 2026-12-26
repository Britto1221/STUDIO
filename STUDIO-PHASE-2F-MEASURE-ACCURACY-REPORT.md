# STUDIO — PHASE 2F MEASURE ACCURACY REPORT

## 1. Unit Verification (`tests/unit/3d-engine/phase2f-measure-accuracy.test.ts`)
- **All 21 Calculators (`CALCULATORS` in `src/features/calculators/registry.ts`):** Registered, executed without throwing, and validated for error handling (`EXIT_VITEST=0`, 3 tests passed).
- **Formula & Boundary Checks Verified:**
  - `scale-convert`: `10` m at `1:100` -> `100` mm; non-numeric and `0` scale rejected.
  - `length`: `2` m -> `2,000` mm; imperial `1` ft -> `12` in.
  - `shape-area`: rectangle `6 x 4` -> `24` m².
  - `site-coverage`: `1000` m² site, `400` m² footprint, `1200` m² floors -> `40%` coverage, `1.2` FAR.
  - `staircase`: `3000` mm rise, `150` mm desired riser -> `20` risers.
  - `room-area`: negative length `-5` rejected.
- **Browser UI (`tests/e2e/phase2f-cross-module-qa.spec.ts`):** Verified `/app/measure/scale-convert` (`test-results/phase2f-qa/measure-scale-convert.png`).
