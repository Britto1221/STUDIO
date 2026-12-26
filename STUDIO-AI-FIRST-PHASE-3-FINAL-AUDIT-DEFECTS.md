# STUDIO — Phase 3 Final Evidence Audit Defect Register

**Audit Date:** 2026-12-24

---

## Documented Limitations & Findings

| ID | Severity | Location / Fixture | Finding | Impact | Disposition |
|---|---|---|---|---|---|
| `P3-AUD-01` | **Medium** (Evidence Boundary) | `tests/unit/vision/ai-first-phase3.test.ts` / `phase3-fixture-metrics.json` | The `0.00600` baseline error comes from a synthetic `0.006` inward perturbation of 4 perimeter box walls, not live Gemini readings of interior walls, openings, or stairs. | Establishes deterministic snap mechanics against real OpenCV outputs, not full-plan live AI accuracy. | Documented transparently |
| `P3-AUD-02` | **Low** | `src/lib/gemini/vision.ts` (line 309) | `snapLayoutToEvidence(readingOf(activeLayout), ...)` does not pass `protectedWallIndexes` because `PlanLayout.walls` does not carry `"confirmed"` provenance (`replaceSketchLayout` and `mergeRecognised` enforce protection instead). | User-confirmed elements stay protected in `SketchModel` / `Analysis`, though `PlanLayout` itself doesn't carry per-wall `confirmed` locks. | Acceptable for Phase 3; tighten if interactive wall-pinning is added |
| `P3-AUD-03` | **Low** | `src/features/vision/prepare/prepare-panel.tsx` | Browser prep currently sends `evidence.lines` (`<= 24`) rather than `evidence.wallGraphSummary` (`<= 200`); `vision.ts` falls back to `localEvidence.lines` when `wallGraphSummary` is omitted. | Primary `index === 0` snapping still works via `lines` fallback (`<= 24` longest Stage B edges); full `wallGraphSummary` forwarding is a small client wiring follow-up. | Deferred |
| `P3-AUD-04` | **Info** | `src/lib/gemini/vision.ts` (line 308) | Snapping is restricted to `index === 0` because `LocalEvidence` has no per-image `wallGraphSummary` array for secondary references. | Safely leaves secondary plans unchanged. | Intentional safety boundary |
