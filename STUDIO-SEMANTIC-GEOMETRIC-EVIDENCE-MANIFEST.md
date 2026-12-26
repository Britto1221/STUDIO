# Studio — Semantic + Geometric Reconstruction Evidence Manifest

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

## 1. Visual Image-Processing & Hybrid Geometry Evidence (`test-results/semantic-geometric-investigation/`)
- [complex-house-line-art.png](file:///c:/prompt-enhancer/test-results/semantic-geometric-investigation/complex-house-line-art.png) (`27,293` B — OpenCV `adaptiveThreshold` + `MORPH_CLOSE` binary line art)
- [complex-house-straight-lines.png](file:///c:/prompt-enhancer/test-results/semantic-geometric-investigation/complex-house-straight-lines.png) (`13,067` B — OpenCV `HoughLinesP` `455` detected segments)
- [complex-house-extracted-polygons-overlay.png](file:///c:/prompt-enhancer/test-results/semantic-geometric-investigation/complex-house-extracted-polygons-overlay.png) (`115,342` B — `inferPlanRegions` 7 contours overlaid with 1:1 matched Luna semantic labels)
- [complex-house-hybrid-top.png](file:///c:/prompt-enhancer/test-results/semantic-geometric-investigation/complex-house-hybrid-top.png) (`22,287` B — CPU top render exposing door-swing fin walls, kitchen counter cutout, and slab overlaps/crossings)
- [complex-house-hybrid-axonometric.png](file:///c:/prompt-enhancer/test-results/semantic-geometric-investigation/complex-house-hybrid-axonometric.png) (`29,569` B — CPU axonometric render confirming non-defensible flood-fill wall artifacts)

## 2. Offline Sources & Reference Evidence
- Original floor-plan fixture (preserved untouched): `tests/fixtures/real-floor-plans/complex-house.jpg`
- Preserved live Luna semantic response (untouched): `test-results/luna-single-request-live-2/execution-result.json`
- Valid traced Case B reference renders: `docs/validation/floor-plans/contact-sheet.png` (row B), `b-axonometric.png`, `b-top.png`
- Offline regression suite: [tests/unit/eval/semantic-geometric-investigation.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/semantic-geometric-investigation.test.ts) (`2/2` passed; `4/4` files / `14/14` tests total; `tsc=0`; `eslint=0`)
