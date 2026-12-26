# STUDIO — AI-First Phase 2 Defect Register

**Date:** 2026-12-24  
**Phase:** 2 (Bounded Review Integration)

---

## 1. Defects Resolved in Phase 2

| Defect ID | Location | Defect | Resolution & Evidence |
|---|---|---|---|
| `AIF-002` | `src/lib/gemini/vision.ts` | `reviewCall()` / `applyReview()` was dead code not wired into `withRecognition()`. | Wired bounded 1-call review into `withRecognition()` with `needsLayoutReview()` triggers and failure/rejection fallbacks (`ai-first-phase2.test.ts` 5/5 passing). |
| `P2-DEF-01` | `src/lib/gemini/layout.ts` (`applyReview`) | `applyReview()` previously stripped Phase 1 metadata (`role`, `thicknessPx`, `columns`, `excludedZones`, `subPlans`, opening `swing`/`tag`, stair `direction`/`treadCount`) and did not block walls added inside `excludedZones`. | Preserved all Phase 1 fields, added `excludedZones` midpoint guard, and enforced `normalizeProvenance()` (`ai-first-phase2.test.ts`). |
| `P2-DEF-02` | `src/lib/gemini/vision.ts` (`mergeRecognised`) | `mergeRecognised()` did not explicitly guard `provenance === "confirmed"` elements from ID collisions or replacement. | Added explicit `confirmed` element preservation in `mergeRecognised()` (`ai-first-phase2.test.ts`). |

---

## 2. Remaining Minor / Deferred Limitations

| ID | Severity | Location | Description | Target Phase |
|---|---|---|---|---|
| `P2-LIM-01` | Low | `src/lib/gemini/layout.ts` (lines 315–316) | 3 ESLint `@typescript-eslint/no-unused-vars` warnings on destructured strip keys (`_wallId`, `_roomId`, `_needsReview`); `0` errors. | Cleanup / Phase 3 |
| `AIF-005` | Medium | `src/lib/vision/layout.ts` | Supporting OpenCV `wallGraph` pixel-snap alignment is intentionally deferred to Phase 3. | Phase 3 |
| `AIF-004` | Medium | `src/lib/geometry/building.ts` | Multi-plan `subPlans` orchestration (`ramsey-house.png`) and calibrated `thicknessPx` consumption are deferred. | Phase 3 / Phase 4 |
