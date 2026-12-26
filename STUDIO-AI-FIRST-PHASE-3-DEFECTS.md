# STUDIO — AI-First Phase 3 Defect Register

**Date:** 2026-12-24  
**Phase:** 3 (Bounded Pixel-Snap Geometric Evidence)

---

## 1. Defects Resolved During Phase 3 Implementation

| ID | Location | Defect | Resolution & Verification |
|---|---|---|---|
| `AIF-005` | `src/lib/vision/pixel-snap.ts`, `src/lib/vision/requests.ts`, `src/lib/gemini/vision.ts` | Stage A/B `wallGraph` was not associated with Gemini walls or guarded by `excludedZones`. | Implemented `associateWallEvidence()` + `snapLayoutToEvidence()` + `wallGraphSummary` + fail-closed `planLayout()` check (`ai-first-phase3.test.ts` 5/5 passing). |
| `P3-DEF-01` | `src/lib/vision/pixel-snap.ts` | Distant unrelated OpenCV candidates on opposite sides of a plan initially produced `"rejected"` instead of `"no_evidence"`. | Filtered distant candidates (`perpDist > maxPerpDistanceNorm * 4 || overlapRatio <= 0`) before classifying `"rejected"` vs `"no_evidence"` (`ai-first-phase3.test.ts`). |

---

## 2. Remaining Deferred Limitations (Phase 4 & Client Wiring)

| ID | Severity | Description | Target |
|---|---|---|---|
| `P3-LIM-01` | Low | Client `prepare-panel.tsx` forwards `evidence.lines` (`<= 24`) today; forwarding full `evidence.wallGraph` into `LocalEvidence.wallGraphSummary` from the browser UI can be enabled without server changes (`withRecognition` already falls back to `localEvidence.lines` when `wallGraphSummary` is absent). | Client prep / Phase 4 |
| `P3-LIM-02` | Medium | `tower-house` thick solid-black masonry walls (wider offsets than `maxPerpDistanceNorm: 0.015`) conservatively reject snaps (`0` snapped, `4` rejected), preserving Gemini geometry untouched rather than risking false coffer-beam alignment. | Expected conservative behavior |
| `AIF-004` | Medium | Multi-plan sheet `subPlans` orchestration (`ramsey-house.png`) remains deferred to Phase 4. | Phase 4 |
