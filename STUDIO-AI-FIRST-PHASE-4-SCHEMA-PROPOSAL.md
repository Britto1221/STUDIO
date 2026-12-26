# STUDIO — AI-First Phase 4 Schema Proposal

**Date:** 2026-12-24  
**Status:** Proposed backward-compatible extensions (no `src/` edits)

---

## 1. Justified Extensions to `LayoutSubPlan` (`src/lib/vision/layout-schema.ts`)

Every new field is **optional** to preserve 100% compatibility with Phase 1–3 payloads:

| Field | Type | Why Necessary | Consuming Stage | Derivability / Safety |
|---|---|---|---|---|
| `drawingKind` | `"floor_plan" \| "site_plan" \| "elevation" \| "section" \| "detail" \| "schedule" \| "legend" \| "other"` | Distinguishes actual floor plans from elevations, sections, schedules (`DOOR SCHEDULE` in `ramsey-house`), and details so non-plans never enter `planLayout()`. | `withRecognition()` triage | Must be AI-classified (`observed`), never guessed from box size. |
| `floorRank` | `number \| null` (`int`, `-2..10`) | Orders stacked storeys (`Basement = -1`, `Ground = 0`, `First = 1`, `Second = 2`) when labels differ (`"Lower Level"`, `"Upper"`). `null` when unknown. | `buildingFromSketch()` (`levels`) | Derived only from explicit label (`levelRank`) or AI `observed` reading; `null` triggers clarification. |
| `buildingId` | `string` (slug, default `"main"`) | Separates multiple independent buildings/units (`Unit A`, `Unit B`, `Guest House`) on one sheet so they are not stacked as floors of one building. | `SketchModel` / `buildingFromSketch()` | AI-observed from labels; separate `buildingId`s must not auto-stack. |
| `provenance` | `"observed" \| "inferred"` | Distinguishes printed floor titles (`"FIRST FLOOR PLAN"`) from inferred floor identity. | `SketchModel` / UI review | `normalizeProvenance` downgrades `low` confidence to `"inferred"`. |
| `scaleNote` | `{ present: boolean; note: string; unit?: LengthUnit } \| null` | Preserves per-subplan scale when a sheet has multiple scales (e.g. `1:100` plan vs `1:20` detail). | `SketchModel` / `Analysis` | Never fabricated; `present: false` keeps proportional mode. |
| `missingInfo` | `string[]` (max `12`) | Records sub-plan-specific gaps (e.g. obscured corner, missing floor label). | `Analysis.missingInformation` | Additive only. |

---

## 2. Sub-Plan Isolation & Cross-Floor Relationship Schemas

- **`PlanLayout.subPlanMeta` (optional):**
  `{ subPlanId: string; sheetRegion: LayoutUnitBox; floorRank: number | null; buildingId: string }`
  Links an isolated cropped `PlanLayout` back to its sheet `region` (`toSheetPoint = [sheet.x + p[0]*sheet.w, sheet.y + p[1]*sheet.h]`), enabling Phase 3 `LocalEvidence` transformation and UI overlay rendering without mixing local `[0..1]` wall coordinates across plans!
- **`CrossFloorLink` (optional on `Analysis` / `SketchModel`):**
  ```ts
  {
    id: string;
    kind: "stair" | "elevator" | "void" | "double_height" | "structural_wall" | "column_stack";
    fromSubPlanId: string;
    toSubPlanId: string | null; // null when upper/lower destination is missing or not shown
    fromElementId: string | null;
    toElementId: string | null;
    confidence: "high" | "medium" | "low";
    provenance: "observed" | "inferred" | "confirmed";
    evidence: string;
  }
  ```
  - **Safety Rule:** `toSubPlanId` MUST be `null` (and flagged in `missingInformation`) whenever a stair/void's destination floor is absent from the sheet (`complex-house.jpg` has a ground stair with no upper floor plan!).

---

## 3. Validation & Normalization Risks

1. **Duplicate/Overlapping Regions:** Reject sub-plan pairs with `IoU > 0.75` for the same `level` (split/duplicate detection); for partial AABB overlaps (`0 < IoU <= 0.75`, like `ramsey-house.png`), inject neighbor `sheetRegion` as an `excludedZone` in the crop.
2. **Coordinate Frame Confusion:** Strictly separate `sheetRegion` (`0..1` full sheet) from local `PlanLayout` walls/rooms (`0..1` within the crop). Never feed sheet-global OpenCV lines into a cropped `PlanLayout` without first applying the affine inverse transform `[ (x - region.x)/region.w, (y - region.y)/region.h ]` and clipping to `[0, 1]`.
