# STUDIO — Phase 4A Defect & Limitation Register

**Date:** 2026-12-24  
**Phase:** 4A (Sheet-Level Multi-Plan Recognition)

---

## 1. Defect Resolved During Phase 4A

| ID | Severity | Location | Defect | Resolution & Verification |
|---|---|---|---|---|
| `P4A-DEF-01` | **High** | `src/lib/vision/layout.ts` (`readingOf`) | `readingOf(layout)` stripped `columns`, `excludedZones`, `subPlans`, and wall metadata when converting `PlanLayout` back to `LayoutReading` for Phase 3 pixel snapping. | Updated `readingOf()` to preserve `columns`, `excludedZones`, `subPlans`, and wall `role`/`thicknessPx`/`confidence`/`provenance` (`ai-first-phase4a.test.ts` 5/5 passing). |

---

## 2. Remaining Limitations (Deferred to Phase 4B+)

| ID | Severity | Description | Target |
|---|---|---|---|
| `P4A-LIM-01` | **Medium** | Multi-plan sheets (`floorSubPlans.length > 1`) currently preserve `subPlans` metadata on `PlanLayout` and skip full-sheet Phase 3 snapping, but still trace walls in a single sheet frame until Phase 4B crop isolation is implemented. | Phase 4B |
| `P4A-LIM-02` | **Low** | Live Gemini accuracy on multi-plan sheets (`ramsey-house.png`) has not been measured yet (offline mocked tests only, `$0.00` API spend). | Owner-gated live eval |
