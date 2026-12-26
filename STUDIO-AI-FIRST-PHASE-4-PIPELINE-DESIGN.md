# STUDIO — AI-First Phase 4 Multi-Plan Pipeline Design

**Date:** 2026-12-24  
**Status:** Architecture design (not implemented)

---

## 1. End-to-End Multi-Plan Pipeline (14-Step Flow)

1. **Receive Sheet:** Client sends `images` + `LocalEvidence` (`wallGraphSummary` / `lines` in sheet coordinates) to `analyzeVision`.
2. **Single-Pass Sheet Triage (`AnalysisProviderSchema`):** Gemini identifies `imageKind`, `subPlans[]` (`drawingKind`, `level`, `floorRank`, `buildingId`, `region`, `confidence`), `scale`, and `nonArchitecturalMarks`.
3. **Single-Plan Fast Path (Backward Compatibility):** If `floor_plan` `subPlans.length <= 1`, run the **exact existing Phases 1–3 pipeline** unchanged.
4. **Validate Sub-Plan Regions (Deterministic):** Clamp boxes to `[0, 1]`, drop degenerate (`w <= 0.05 || h <= 0.05`), filter out non-`floor_plan` regions (`elevation`, `section`, `schedule`, `detail`), and detect near-duplicate regions (`IoU > 0.75`).
5. **Compute Neighbor Exclusions:** For each validated `floor_plan` `S_i`, collect overlapping neighbor `subPlans` (`S_j`, `j !== i`) and map `S_j.region` into `S_i`'s local `[0..1]` crop coordinates as `excludedZones` (`confidence: "high"`).
6. **Deterministic Crop Extraction (`sharp`):** Crop `images[index]` to `S_i.region` (with bounded `1–2%` padding clamped to image bounds) into an isolated `Source` buffer.
7. **Independent Layout Recognition (`readLayout`):** Run `readLayout()` on `S_i`'s cropped image in local `[0..1]` coordinates (`walls`, `ovals`, `labels`, `openings`, `stairs`, `columns`, `excludedZones`).
8. **Independent Topology (`planLayout`):** Run `joinWalls()` + `@pascal-app/core` `extractRooms()` on `S_i` independently—walls from `S_i` can never connect to or inherit walls from `S_j`.
9. **Operation-Level Bounded Review (Phase 2 Preserved):** Preserve `reviewBudgetRemaining = 1` across the entire operation; if `S_i` needs review and budget remains, run `reviewCall()` on `S_i`'s crop + red-line overlay.
10. **Independent Supporting Pixel Snap (Phase 3 Preserved):** Transform `LocalEvidence` OpenCV lines intersecting `S_i.region` into `S_i`'s local `[0..1]` frame, and run `snapLayoutToEvidence()` + fail-closed `planLayout()` validation.
11. **Independent Geometry & Validation:** Assign each `S_i` a distinct `PlanLayout` entry (`subPlanMeta` + virtual source index) and pass into `SketchModel` → `buildingFromSketch()` → `validateGeometry()`, placing each floor on its own `level` (`levelRank`).
12. **Cross-Floor Assembly (`CrossFloorLink`):** Match `planRegistrations` or confirmed stair/column landmarks between floors when supported; otherwise keep `toSubPlanId: null` and preserve alignment uncertainty.
13. **Uncertainty & Missing Info:** Surface missing floor labels, obscured corners, or unaligned storeys in `Analysis.missingInformation` and `LayoutIssue`s.
14. **User Clarification:** Prompt user via `Questions` when floor order, building separation (`multi-unit` vs `multi-storey`), or scale calibration is ambiguous.

---

## 2. Ramsey House (`ramsey-house.png`) Walkthrough

- **Sheet Triage:** Identifies `SECOND FLOOR PLAN` (`floorRank: 2`, upper-left + north wing), `FIRST FLOOR PLAN` (`floorRank: 1` or `0`, bottom-right + kitchen wing), `DOOR SCHEDULE` (`drawingKind: "schedule"` → excluded), scale bars, and HABS border (`excludedZones`).
- **Overlapping AABB Handling:** The central overlap zone (`x≈0.37..0.69, y≈0.36..0.54`) contains the 1F kitchen-wing top-left corner and 2F bottom-right corner. Because each crop injects the other plan's footprint/region as a high-confidence `excludedZone`, neither `readLayout()` nor Phase 3 `snapLayoutToEvidence()` can pull walls across the boundary.
- **Result:** `FIRST FLOOR PLAN` and `SECOND FLOOR PLAN` are constructed on separate `levels` (`base = 0` and `base = storey`) rather than merged into one flat floor.

---

## 3. Existing Functions Reused vs Future Changes

- **Reused unchanged:** `joinWalls()`, `extractRooms()`, `applyReview()`, `associateWallEvidence()`, `snapLayoutToEvidence()`, `validateGeometry()`, `preservesReferenceGeometry()`.
- **Future Phase 4 edits (when authorized):** `src/lib/vision/layout-schema.ts` (optional `subPlans`/`subPlanMeta`/`CrossFloorLink`), `src/lib/gemini/vision.ts` (sub-plan crop loop + local `LocalEvidence` transform), `src/lib/geometry/building.ts` (`activeLayouts` keyed by `(source, subPlanId)` instead of `source` alone).
