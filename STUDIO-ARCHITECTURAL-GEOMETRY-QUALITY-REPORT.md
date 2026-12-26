# Studio — Architectural Geometry Quality Report

## Beyond Bare Pavilions

`src/lib/3d-engine/architectural-model.ts` replaces the simplistic 4-column pavilion fallback in `assembly-dispatcher.ts` for `residential-architecture` and `architectural-interior` scenes with a complete multi-part architectural builder (`buildArchitecturalBuildingGroup`):

- **Structural Completeness:** Ground plinth, interior oak floor, exterior perimeter walls, interior room partitions, upper floor slab & roof terrace (for 2-story residences), flat roof slab with parapet walls, entrance canopy with pilasters, framed multi-pane windows, doors, interior staircase, and furniture footprints.
- **Optional Landscaping:** Trees and shrubs are included only when residential/exterior/garden context is requested (`includeLandscaping`), never randomly added to unrelated scenes.
- **Semantic Completeness Validator (`validateArchitecturalCompleteness`):** Checks 8 criteria (`hasFloorSlab`, `hasExteriorWalls`, `hasRoofAndParapet`, `hasWindowsAndGlazing`, `hasEntranceDoor`, `hasStructuralSupports`, `hasValidRooms`, `hasUpperFloorWhenMultiLevel`), achieving `100%` (`complete: true`) on generated residential models and rejecting bare column/slab models in unit tests (`tests/unit/3d-engine/architectural-presentation.test.ts`).
