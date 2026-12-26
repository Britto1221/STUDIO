# STUDIO — AI-First Phase 1 Defect & Limitation Register

**Date:** 2026-12-24  
**Phase:** 1 (Schema, Normalization & Prompts)

---

## 1. Defects Resolved in Phase 1

| Defect ID | Resolution | Verification |
|---|---|---|
| `AIF-003` (Schema part) | Added optional `excludedZones`, `columns`, wall `role`/`thicknessPx`/`confidence`/`provenance`, opening `swing`/`tag`, and stair `direction`/`treadCount`/`landings`/`fromLevel`/`toLevel` to `WireLayout`, `LayoutReading`, and `PlanLayout`. | `ai-first-phase1.test.ts` (6/6 passing) |
| `AIF-004` (Schema part) | Added strictly backward-compatible `subPlans` schema support without altering single-plan execution. | `ai-first-phase1.test.ts` + `layout.test.ts` |

---

## 2. Unresolved Limitations Intentionally Deferred to Phases 2–4

| ID | Limitation | Target Phase |
|---|---|---|
| `AIF-002` | `reviewCall()` / `applyReview()` is not yet wired into `withRecognition()` in `src/lib/gemini/vision.ts` when `planLayout()` detects `open_end` or `no_rooms`. | Phase 2 |
| `AIF-005` | OpenCV Stage A/B `wallGraph` is not yet wired into `LocalEvidence` or `alignWallsToPixelEvidence()` (`excludedZones`-guarded snap). | Phase 2 / 3 |
| `AIF-004` (Orchestration) | Multi-plan `subPlans` routing (`ramsey-house.png` 1F + 2F separation in `buildingFromSketch`) is schema-ready only; multi-plan execution is deferred. | Phase 4 |
| `AIF-006` | `buildingFromSketch()` still uses assumed `0.23 m` wall thickness until calibrated `thicknessPx` consumption is wired. | Phase 3 |
| `AIF-007` | `elementsFromLayout()` still emits rooms and stairs only (openings/columns stay on `PlanLayout`). | Phase 3 |
