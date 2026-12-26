# Studio — Multi-View Architecture Report

## Single Shared Scene Representation

All six primary views (`3D`, `Front`, `Side`, `Plan`, `Section`, `Rooms`) and `Details` read from a single persisted artifact payload (`ScenePlan`, optional `SceneManifest`, optional `Geometry`, and `paintHex`) via `deriveArchitecturalModel()` and `buildArchitecturalBuildingGroup()` (`src/lib/3d-engine/architectural-model.ts`).

No separate manually maintained models exist per view:

- **3D:** `PerspectiveCamera` with `OrbitControls` (orbit, zoom, pan, `Fit Model`, `Reset Camera`).
- **Front:** `OrthographicCamera` aligned along `+Z` (`[center.x, center.y, center.z + maxDim * 2]`) with vertical height callout (`6.00 m`).
- **Side:** `OrthographicCamera` aligned along `+X` (`[center.x + maxDim * 2, center.y, center.z]`) preserving architectural proportions.
- **Plan:** Top-down `OrthographicCamera` (`up: [0, 0, -1]`) hiding roof/parapet/upper slab layers on the shared `THREE.Group` to expose actual interior partitions, stairs, openings, and furniture footprints.
- **Section:** Real-time WebGL `THREE.Plane` clipping (`renderer.localClippingEnabled = true`) slicing the shared `THREE.Group` with an adjustable `Section Cut Z` slider.
- **Rooms:** Scaled SVG floor-zone diagram and room schedule derived directly from `ArchitecturalModel.rooms`.

Revision switching (`v1` ↔ `v2`) preserves the selected artifact revision and re-hydrates its persisted `ScenePlan` and `paintHex`.
