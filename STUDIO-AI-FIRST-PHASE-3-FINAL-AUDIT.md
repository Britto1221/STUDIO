# STUDIO — Phase 3 Final Evidence Audit

**Final Recommendation:** **`PHASE 3 ACCEPTED WITH DOCUMENTED LIMITATIONS`**  
**Audit Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Production `src/` Changes Made During Audit:** None (`0` — read-only audit)  
**AI API Spend:** `$0.00`

---

## 1. Implementation Verification

Inspected [pixel-snap.ts](file:///c:/prompt-enhancer/src/lib/vision/pixel-snap.ts), [requests.ts](file:///c:/prompt-enhancer/src/lib/vision/requests.ts), [vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts), [ai-first-phase3.test.ts](file:///c:/prompt-enhancer/tests/unit/vision/ai-first-phase3.test.ts), and [phase3-fixture-metrics.json](file:///c:/prompt-enhancer/test-results/ai-first-phase3/phase3-fixture-metrics.json):

- **Gemini semantic authority & OpenCV supporting role:** Confirmed. `snapLayoutToEvidence()` only adjusts existing straight Gemini `walls` perpendicularly (`<= 0.015`); OpenCV never creates walls, rooms, openings, stairs, or columns.
- **Protected & curved walls:** Confirmed. `wall.through !== null` returns `"no_evidence"` (`curved_wall_preserved`), and `protectedWallIndexes` returns `"rejected"` (`protected_wall`). *(Note: `vision.ts` line 309 calls `snapLayoutToEvidence()` without passing `protectedWallIndexes`, because `PlanLayout.walls` does not store `"confirmed"` provenance; user-confirmed rooms remain protected in `replaceSketchLayout()` and `mergeRecognised()`.)*
- **Excluded-zone protection:** Confirmed. High-confidence `excludedZones` reject any candidate touching or crossing them (`excluded_zone_high_confidence`); low-confidence zones set `excludedPenalty: true`, downgrade alignment confidence to `"low"`, and skip snapping.
- **Snapping displacement bound & Phase 2 budget:** Confirmed. `Math.abs(shift) > 0.015` is rejected, `reviewBudgetRemaining = 1` remains enforced across all references, and zero extra Gemini calls are added.
- **Fail-closed validation:** Confirmed. `vision.ts` lines 311–326 re-runs `planLayout()` after snapping and rejects any adjustment that reduces `rooms.length` or increases `open_end` count. Full `validateGeometry()` runs downstream after `buildSketchModel()` → `buildingFromSketch()`.

---

## 2. Metric Provenance Audit (`0.00600` Baseline Error)

**Exact provenance of the `0.00600` baseline errors in [phase3-fixture-metrics.json](file:///c:/prompt-enhancer/test-results/ai-first-phase3/phase3-fixture-metrics.json):**
- In `ai-first-phase3.test.ts` (lines 224–278), each fixture was given a **4-wall outer perimeter box** (`fix.box = [x0, y0, x1, y1]`):
  - `synthetic-12x8`: `[166, 188, 695, 568]`
  - `complex-house`: `[34, 128, 772, 545]`
  - `tower-house`: `[108, 25, 1175, 1240]`
  - `ramsey-house`: `[252, 290, 509, 428]` (First Floor box)
- A **synthetic perturbed `LayoutReading`** was constructed by shifting all 4 perimeter walls inward by `drift = 0.006` (`ny0 + 0.006`, `nx1 - 0.006`, `ny1 - 0.006`, `nx0 + 0.006`).
- Both `meanAbsErrorNormBefore` (`0.00600`) and `meanAbsErrorNormAfter` were computed against `fix.box` using the exact same `avgErr()` formula measuring perpendicular centerline displacement of those 4 synthetic perimeter walls.
- **Explicit Disclosure:** This proves deterministic alignment behavior against real `processOpenCV()` Stage A/B candidates on synthetic perimeter perturbations, **not** end-to-end live Gemini accuracy on real architectural drawings.

---

## 3. Accuracy Evidence & Multi-Reference Behavior

- **Independent Reference Precision/Recall/F1:** Standalone OpenCV Stage A/B accuracy on the full independent reference annotations was established in prior audits (`synthetic-12x8` `F1=1.000`; `complex-house` `F1=0.639`; `ramsey-house` `F1=0.539`; `tower-house` `F1=0.417`). End-to-end Gemini + Phase 3 snapping Precision/Recall/F1 across full interior plans cannot be reported here because live Gemini calls are prohibited (`$0.00` spend).
- **Multi-Reference Behavior (`index === 0` in `vision.ts` line 308):** `LocalEvidence` (`requests.ts`) only carries one `lines` / `wallGraphSummary` payload for the primary reference (`index === 0`). Restricting snapping to `index === 0` is an **intentional safety restriction** so secondary references (`index > 0`) are never snapped against the primary reference's pixel coordinates.

---

## 4. Architectural Correctness Boundaries

- **Proven by Phase 3:** Association state machine (`matched`/`ambiguous`/`rejected`/`no_evidence`), `excludedZones` blocking, `<= 0.015` bounded perpendicular snapping, fail-closed `planLayout()` rollback, and 158/158 offline unit/geometry tests passing.
- **Unproven / Deferred:** Live Gemini interior wall reconstruction, door/window/column/stair accuracy on real plans, multi-plan sheet separation (`ramsey-house` 1F+2F, Phase 4), and real-world metric scale calibration.
