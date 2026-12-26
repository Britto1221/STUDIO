# STUDIO — AI-First Architectural Pipeline Defect Register

**Date:** 2026-12-24  
**Scope:** Architectural, schema, and integration gaps identified in the current Vision → Geometry pipeline.

---

## Defect Register

| ID | Component / File | Observed Defect | Evidence | Impact | Resolution Phase |
|---|---|---|---|---|---|
| `AIF-001` | `src/lib/gemini/vision.ts`, `src/lib/vision/schemas.ts` | Single-pass `Analysis` elements omit `shape` polygons (`region` bounding boxes only) when `passes.layout` is not used or fails. | `test-results/luna-single-request-live-2/execution-result.json`: 12/12 elements had `hasShape: false`, `geometryConstructed: false`. | `buildSketchModel()` returns `null`; no 3D geometry constructed. | Phase 1–2 (prioritize `WireLayout` + `reviewCall` recovery) |
| `AIF-002` | `src/lib/gemini/vision.ts` (`withRecognition`) | `reviewCall()` and `applyReview()` exist in `src/lib/gemini/layout.ts` (lines 74–119) but are never invoked by `withRecognition()` when `planLayout()` has `open_end` or `no_rooms`. | `src/lib/gemini/vision.ts` lines 250–266 only call `readLayout()`, then immediately fall back to `recogniseDrawing()`. | Recoverable missed walls or open room loops fail directly to label-by-label mode. | Phase 2 |
| `AIF-003` | `src/lib/vision/layout-schema.ts`, `src/lib/gemini/layout.ts` | `WireLayout` lacks `excludedZones` (furniture, counters, coffers, inset borders), `columns`, wall `role`/`thicknessPx`/`confidence`/`provenance`, and stair `direction`/`treadCount`. | `src/lib/gemini/layout.ts` lines 13–31. | Supporting OpenCV lines cannot know which image regions AI excluded as non-walls, and thickness/stair direction are lost. | Phase 1 |
| `AIF-004` | `src/lib/vision/layout-schema.ts`, `src/lib/geometry/building.ts` | Multi-plan sheets (`ramsey-house.png` with 1F + 2F on one image) have no `subPlans` level partitioning in `WireLayout`. | `src/lib/gemini/layout.ts` prompt asks to *"trace only the primary floor plan"*; `building.ts` maps one `PlanLayout` to one `level`. | Second storey on a single multi-plan sheet is ignored or risks cross-floor overlap. | Phase 1 & Phase 3 |
| `AIF-005` | `src/lib/image-processing/wall-extraction.ts`, `src/lib/gemini/vision.ts` | OpenCV Stage A/B `wallGraph` is not forwarded in `LocalEvidence` (`requests.ts`) and cannot disambiguate attached cabinetry, ceiling coffers, or inset borders alone. | Stage A/B audits: `65.2%–85.1%` of retained OpenCV FPs share the main wall component. | Standalone CV produces low precision (`0.289–0.524`) on real plans. | Phase 2 (demote CV to `excludedZones`-guarded snap evidence) |
| `AIF-006` | `src/lib/geometry/building.ts` | `buildingFromSketch()` hardcodes `thickness = 0.23 m` for `layout.walls` unless `externalWallThickness` is manually supplied. | `src/lib/geometry/building.ts` lines 307, 355. | Thick historic masonry (`tower-house`) vs thin partitions cannot reflect observed image thickness even when scale is calibrated. | Phase 3 |
| `AIF-007` | `src/lib/vision/layout-elements.ts`, `src/lib/vision/sketch-model.ts` | `elementsFromLayout()` only converts `rooms` and `stairs` to `Element[]`, leaving `openings` and `columns` out of `SketchModel.spaces` (though `building.ts` reads `layout.openings`). | `src/lib/vision/layout-elements.ts` lines 25–60. | Openings/columns are less visible in `SketchModel` review/editing UI prior to 3D build. | Phase 3 |
