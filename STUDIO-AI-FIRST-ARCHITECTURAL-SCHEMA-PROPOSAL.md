# STUDIO — AI-First Architectural Schema Proposal

**Date:** 2026-12-24  
**Status:** Proposed schema extensions (no `src/` files modified)

---

## 1. Current Schema Capabilities vs Gaps

Inspected schemas:
- `Element`, `ElementShape`, `Analysis`, `AnalysisProviderSchema` ([schemas.ts](file:///c:/prompt-enhancer/src/lib/vision/schemas.ts))
- `WireLayout`, `WireReview` ([layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts))
- `LayoutReading`, `PlanLayout`, `LayoutWall`, `LayoutOpening`, `LayoutStair` ([layout-schema.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-schema.ts))
- `LocalEvidence` ([requests.ts](file:///c:/prompt-enhancer/src/lib/vision/requests.ts))

| Architectural Concept | Current Support | Identified Gap | Proposed Additive Extension |
|---|---|---|---|
| **Pixel / Grid Coordinates** | `WireLayout` uses `0..1000` grid; `PlanLayout` normalizes `0..1`. | `Analysis.elements` often returns `region` boxes without `shape` polygons (`luna-single-request-live-2`). | Require `WireLayout` / `LayoutReading` as primary geometric carrier for `floor_plan` references; keep `0..1` normalized `shape` on `Element`. |
| **Wall Centerlines & Thickness** | `LayoutWall` has `{ a, b, through, outer }`. `buildingFromSketch` hardcodes `0.23 m`. | No `wallRole`, no `thicknessPx` / `thicknessNote`, no `confidence` or `provenance` per wall, no `uncertainty` reason. | Add optional `role: "exterior" | "interior" | "partition" | "curtain"`, `thicknessPx?: number | null`, `confidence: Confidence`, `provenance: "observed" | "inferred"`, `uncertainty?: string` to `WireLayout.walls` and `LayoutGraphWall`. |
| **Door & Window Openings** | `LayoutOpening` has `{ kind, at, ends? }` and `wallId` after `planLayout`. | No `swingDirection` / `hingeSide`, no `widthLabel` (e.g. `BRH 87.50` / door schedule tag), no `confidence`. | Add optional `tag?: string`, `swing?: "in" | "out" | "double" | "sliding" | "unknown"`, `confidence?: Confidence` to `LayoutOpening`. |
| **Stairs & Landings** | `LayoutStair` has `{ curved, points, entranceSteps }`. | No `direction` (`up` / `down` / `unknown`), no `landings`, no `treadCount` or printed annotation (`16 Stg.`). | Add optional `direction?: "up" | "down" | "unknown"`, `treadCount?: number | null`, `landings?: Pt[]`, `note?: string` to `LayoutStair`. |
| **Columns, Fixtures & Non-Wall Marks** | `Analysis.nonArchitecturalMarks` exists, but `WireLayout` has no explicit slot for columns or excluded furniture/coffer/border zones. | `tower-house` coffers & `ramsey-house` borders aren't explicitly recorded in `WireLayout`, making pixel verification blind to why lines were skipped. | Add optional `columns?: { at: Pt; shape: "circle" | "rect"; radiusPx?: number }[]` and `excludedZones?: { kind: "furniture" | "kitchen_counter" | "ceiling_coffer" | "sheet_border" | "dimension_chain" | "schedule"; region: Region }[]` to `WireLayout` / `PlanLayout`. |
| **Multi-Plan Sheets & Levels** | `Analysis.sources` has `level`; `WireLayout` assumes 1 primary plan per image. | Multi-plan sheets (`ramsey-house.png`: 1F + 2F + Kitchen wing) cannot declare multiple sub-plan bounding regions & levels in one `WireLayout`. | Add optional `subPlans?: { id: string; level: string; region: Region; wallIndexes: number[] }[]` to `WireLayout` / `PlanLayout`. |
| **Supporting OpenCV Evidence** | `LocalEvidence` forwards `lines` (`<= 24`) and `structure.straightLineCount`. | `evidence.wallGraph` and `evidence.wallFilterMetrics` are not exposed in `LocalEvidence` or used by `planLayout()`. | Add optional compact `wallGraphSummary` (high-confidence Stage A/B edges + junctions) to `LocalEvidence` strictly as `provenance: "local"` alignment hints. |

---

## 2. Provenance & Uncertainty Preservation Rules

Every element and wall in the proposed schema strictly preserves Studio's existing provenance hierarchy:
1. **`confirmed`:** User-verified dimensions, room labels, or edited walls (`replaceSketchLayout` + `preservesReferenceGeometry`).
2. **`observed`:** Directly drawn in the image and verified by Gemini (`WireLayout`) with clear linework.
3. **`inferred`:** Reasoned by AI (e.g., inferred partition across an open Living/Dining boundary, or `direction: "unknown"` stair) — must carry `uncertainty` reason and never be silently upgraded to `observed`/`confirmed`.
4. **`local`:** OpenCV Stage A/B candidate lines/junctions — strictly supporting pixel-alignment evidence; never creates walls on its own if Gemini marked the zone as `excludedZones` (furniture, coffer, border).
5. **No Dimension Invention:** `visibleDimensions` and `scale` remain the sole sources of calibrated meters; absent those, `Geometry.basis.kind` remains `"proportional"`.
