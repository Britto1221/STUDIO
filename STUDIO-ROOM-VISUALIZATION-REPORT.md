# Studio — Room Visualization Report

## Spatial Organization & Grounded Provenance

The `Rooms` tab (`src/components/artifacts/artifact-presentation.tsx`) renders directly from `ArchitecturalModel.rooms` (`src/lib/3d-engine/architectural-model.ts`):

- **Supplied Geometry:** When `Geometry` (`src/lib/vision/schemas.ts`) is present in the persisted artifact payload, room labels, outlines, and dimensions are derived directly from the supplied geometry and tagged `dimensionsSource: "supplied"`.
- **Conceptual ScenePlan Synthesis:** When only a `ScenePlan` is present, `deriveArchitecturalModel()` synthesizes non-overlapping room zones (`Living Room`, `Bedroom 1`, `Entrance`, `Bathroom`, `Kitchen`, `Bedroom 2`, and upper-level `Roof Terrace`, `Upper Hall & Stair`, `Master Suite` for 2-story buildings) and explicitly tags them `dimensionsSource: "conceptual"` in both `Rooms` and `Details`.
- **Floor Filtering:** Multi-story buildings include `Ground Floor` / `Upper Floor` filtering so rooms match their corresponding `Plan` level 1:1.
- **Schedule & Diagram:** Displays both a scaled SVG spatial diagram and a structured room list with `width × depth (m)` and `area (m²)`.
