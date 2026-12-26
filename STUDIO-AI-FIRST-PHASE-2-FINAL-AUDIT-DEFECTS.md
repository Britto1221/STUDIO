# STUDIO — Phase 2 Final Corrective Audit Defect Register

**Date:** 2026-12-24  
**Scope:** Corrective audit findings resolved prior to Phase 3 authorization.

---

## 1. Defects Resolved in Corrective Audit

| ID | Severity | Location | Defect | Resolution & Verification |
|---|---|---|---|---|
| `P2-AUD-01` | **High** | `src/lib/gemini/vision.ts` (`withRecognition`) | Review budget was enforced per plan reference rather than per recognition operation (`<= 1` review total). | Added operation-level `reviewBudgetRemaining = 1` decremented before `reviewCall()` (`ai-first-phase2.test.ts` 4 multi-reference scenarios passing). |
| `P2-LIM-01` | **Low** | `src/lib/gemini/layout.ts` (`applyReview`) | 3 ESLint `@typescript-eslint/no-unused-vars` warnings (`_wallId`, `_roomId`, `_needsReview`). | Replaced spread-rest with explicit property mapping (`EXIT_LINT=0`, 0 errors, 0 warnings). |

---

## 2. Remaining Deferred Items (Phases 3–4 Only)

- **Phase 3:** Supporting OpenCV `wallGraph` pixel-snap alignment (`excludedZones`-guarded) and calibrated wall thickness consumption.
- **Phase 4:** Multi-plan `subPlans` orchestration (`ramsey-house.png`).
