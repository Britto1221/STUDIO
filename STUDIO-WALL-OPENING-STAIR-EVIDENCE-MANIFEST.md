# Studio — Wall, Opening & Stair Extraction Evidence Manifest

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

## 1. Investigation Script & Executed Commands

| Artifact / Command | Result / Exit Code | Notes |
| --- | --- | --- |
| [tests/unit/eval/wall-opening-stair-feasibility.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-opening-stair-feasibility.test.ts) | SHA-256: `70B095D0C98DAAE43490145876B0302C693DD2250C8EB65F34EA8289CF50F2D4` | Non-production test measuring `processOpenCV`, parallel pairing, openings, stairs, and generating overlays |
| `npx vitest run tests/unit/eval/wall-opening-stair-feasibility.test.ts tests/unit/eval/semantic-geometric-investigation.test.ts tests/unit/visual/structural.test.ts --maxWorkers=1` | **`EXIT_VITEST=0`** (`3 / 3` files, `6 / 6` tests, `8.62s`) | Executed offline with `{ cv }` wrapper (zero runaway workers) |
| `npx tsc --noEmit` | **`EXIT_TSC=0`** | Full repo TypeScript check |
| `npx eslint tests/unit/eval/wall-opening-stair-feasibility.test.ts` | **`EXIT_LINT=0`** | `0` errors, `0` warnings |

## 2. Fixtures Inspected (Preserved Untouched)
- `tests/fixtures/real-floor-plans/complex-house.jpg` (`842×569`)
- `tests/fixtures/real-floor-plans/tower-house.jpg` (`1415×1493`)
- `tests/fixtures/real-floor-plans/ramsey-house.png` (`640×522`)
- `tests/fixtures/real-floor-plans/synthetic-residential-12x8.png` (`1536×1024`)

## 3. Generated Quantitative & Visual Evidence (`test-results/wall-opening-stair-feasibility/`)

| File | SHA-256 | Purpose |
| --- | --- | --- |
| [metrics.json](file:///c:/prompt-enhancer/test-results/wall-opening-stair-feasibility/metrics.json) | `534285438B400BCD4E011F5880A279FFA4810E9F9BD46DE55A2D508B87F72FA8` | Quantitative line, contour, pair, and zero-opening/stair metrics |
| [complex-house-feasibility-overlay.png](file:///c:/prompt-enhancer/test-results/wall-opening-stair-feasibility/complex-house-feasibility-overlay.png) | `6BD63B6791C7DA0F3E38AAD68A607BA46C0B439CBD0B8B2294169B0C43F87F7F` | Blue paired segments vs red unpaired lines on `complex-house.jpg` |
| [tower-house-feasibility-overlay.png](file:///c:/prompt-enhancer/test-results/wall-opening-stair-feasibility/tower-house-feasibility-overlay.png) | `80EC1AA44AA154B7CB6B2D3FD81DF05E1C84623D568E24CACDF57D48E5289373` | Visually exposes ceiling beam grid & poché noise on `tower-house.jpg` |
| [ramsey-house-feasibility-overlay.png](file:///c:/prompt-enhancer/test-results/wall-opening-stair-feasibility/ramsey-house-feasibility-overlay.png) | `78124C2D876BF9D0364B1A686799AFEBA86B2261E136C7A2F85B5A89955F2944` | Visually exposes sheet border, stamp box, and dual-floor pairing on `ramsey-house.png` |
| [synthetic-12x8-feasibility-overlay.png](file:///c:/prompt-enhancer/test-results/wall-opening-stair-feasibility/synthetic-12x8-feasibility-overlay.png) | `20B60C9CB72F0B223D8F4027BDB483B0903C15E921B195E7AD017D133E6012B5` | Visually exposes text glyph pairing & wall/window indistinguishability |

## 4. Limitations
- Experiments run deterministically offline (`$0.00` API spend) without modifying `src/` implementation files.
- Parallel-pair diagnostics represent empirical capabilities over Studio's `HoughLinesP` edge extractor rather than a production wall-reconstruction solver.
