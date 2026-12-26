# STUDIO — AI-First Phase 4 Failure Modes & Safety Register

**Date:** 2026-12-24  
**Principle:** Fail safely and preserve uncertainty rather than producing confidently wrong multi-floor geometry.

---

## Failure-Mode & Safety Register

| ID | Failure Mode | Severity | Detection Method | Expected System Behavior | Regression Test |
|---|---|---|---|---|---|
| `P4-FM-01` | Two plans accidentally merged into one floor | **Critical** | `several_names` / duplicate exterior loops / `subPlans.length >= 2` sharing `level` | Reject combined layout; enforce distinct `(subPlanId, level)` per plan; request clarification if levels match. | `ramsey-house` 1F+2F separation test |
| `P4-FM-02` | One plan split into multiple false plans | **High** | Overlapping regions (`IoU > 0.75`) or incomplete open loops along split seam | Merge duplicate/high-IoU boxes only if same `level` & `drawingKind`; otherwise flag conflict for user review. | Split-wing vs duplicate-box test |
| `P4-FM-03` | Elevation/section/schedule interpreted as floor plan | **Critical** | `drawingKind !== "floor_plan"` in `subPlans` | Exclude non-plan regions before `readLayout()` / `planLayout()`. | Sheet with plan + elevation + schedule |
| `P4-FM-04` | Floor labels assigned to wrong plan | **High** | `label_outside` / conflicting printed title inside crop vs `subPlan.level` | Keep printed label inside crop authoritative over sheet-level guess; surface conflict in `Analysis.conflicts`. | Swapped 1F/2F label test |
| `P4-FM-05` | Missing or duplicated floor labels | **High** | `level === ""` or two `floor_plan`s share identical `floorRank` & `buildingId` | Do NOT invent storey order; set `floorRank: null`, keep unstacked or flag `Question` (`building.floor_count` / level name). | Unlabeled 2-plan sheet test |
| `P4-FM-06` | Overlapping plan AABBs leak neighbor walls | **Critical** | Neighbor wall midpoint falls inside overlapping `subPlan` `excludedZone` | Inject neighbor region into crop `excludedZones`; block Phase 3 snap & `applyReview` inside it. | `ramsey-house` overlap-masking test |
| `P4-FM-07` | Incorrect sheet ↔ local coordinate transform | **Critical** | Transformed `LocalEvidence` outside `[0, 1]` or misaligned with cropped image aspect | Clamp/clip lines to `[0, 1]`; recompute `aspect = cropWidth / cropHeight`; fail-closed if `planLayout` degrades. | Crop transform round-trip test |
| `P4-FM-08` | Walls crossing plan boundaries | **High** | Wall segment extends beyond `[0, 1]` crop or enters neighbor `excludedZone` | Clamp at crop boundary; flag `open_end` rather than extending into neighbor plan. | Boundary-crossing wall test |
| `P4-FM-09` | Openings assigned to wrong floor | **High** | Opening `wallId` lookup scoped strictly to `(source, subPlanId)` `topologyWalls` | Never search walls of another `subPlanId` or `level`. | Cross-floor opening isolation test |
| `P4-FM-10` | Stairs connected to unsupported destinations | **Medium** | `toSubPlanId` absent from sheet (`complex-house.jpg` has 1 floor only) | Keep `toSubPlanId: null`; record in `missingInformation`; never invent an upper slab/floor. | Single-floor stair `toSubPlanId: null` test |
| `P4-FM-11` | Geometry duplicated between floors | **High** | `buildingFromSketch()` `sameDrawing` check falsely treats `First` and `Second` crops of one sheet as duplicates | Key `sameDrawing` by `imageIndex` only when `subPlanId` is absent; distinct `subPlanId`s are distinct floors. | 2-floor same-sheet non-dedup test |
| `P4-FM-12` | Incorrect scale transfer across sub-plans | **Medium** | Sheet has multiple scale bars or detail inset at different scale | Require per-subplan `scaleNote`; keep proportional if absent or conflicting. | Mixed-scale sheet test |
| `P4-FM-13` | Protected/confirmed geometry overwritten | **Critical** | `provenance === "confirmed"` element IDs / rooms | `mergeRecognised` + `replaceSketchLayout` preserve all `confirmed` elements untouched. | Multi-plan confirmed-room protection test |
| `P4-FM-14` | Partial recognition silently treated as complete | **High** | `PlanLayout.rooms.length === 0` or `reviewBudgetExhausted` | Report incomplete sub-plan in `limitations` / `unplaced`; never fabricate polygons from boxes. | Partial 2-plan failure isolation test |
