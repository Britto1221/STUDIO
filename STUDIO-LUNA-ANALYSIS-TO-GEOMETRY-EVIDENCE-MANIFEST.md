# Studio — Luna Analysis to Geometry Evidence Manifest

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

## 1. Preserved Live Input Evidence (Untouched)
- `tests/fixtures/real-floor-plans/complex-house.jpg` (public-domain source drawing, Wikimedia Commons)
- `test-results/luna-single-request-live-2/raw-response.json` (`HTTP 200`, `gpt-6-luna`)
- `test-results/luna-single-request-live-2/execution-result.json` (`geometryConstructed: false`, `visualEvaluated: false`)
- `test-results/luna-single-request-live-2/budget.json` (`$0.004745` actual)

## 2. Offline Contrast Evidence (Polygon-Traced Canonical Geometry Baseline)
Previously generated deterministic CPU software inspection renders of `complex-house.jpg` (`traces.ts` Case `b`, when explicit `shape.points` outlines ARE provided) — visually verified in `contact-sheet.png`:
- `docs/validation/floor-plans/b-axonometric.png` (24,642 B)
- `docs/validation/floor-plans/b-top.png` (17,874 B)
- `docs/validation/floor-plans/contact-sheet.png` (218,233 B — row B shows angled bay, L-shaped living/dining & entrance, 7 doors/windows, diagonal stair)
- Verified cleanly in [luna-analysis-geometry.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/luna-analysis-geometry.test.ts) (offline in-memory PNG generation check: `89504e470d0a1a0a` header valid, `openings: 7`, `stairs: 1`, `validation.errors: []`).

## 3. Single-Request Live Luna Geometry Output Status
- **Live Luna canonical geometry:** **Not constructed** (`buildSketchModel` returns `null` due to missing `shape` polygons/polylines and `region: null` on walls/openings).
- **Live Luna rendered PNGs / visual score:** **None produced** (`visualEvaluated: false`; no scores fabricated).
