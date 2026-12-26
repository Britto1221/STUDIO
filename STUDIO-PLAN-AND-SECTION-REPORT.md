# Studio — Plan and Section Report

## True Top-Down Plan

In `Plan` mode (`src/components/artifacts/artifact-3d-viewport.tsx`), `UnifiedWebGLRenderer` switches to an orthographic top-down camera (`up: [0, 0, -1]`) and toggles visibility on roof, parapet, and upper-floor layers of the shared `THREE.Group`:

- Multi-floor support: `Ground Floor` / `Upper Floor` switcher lets users inspect each level's interior partitions, staircase, openings, and furniture footprints.
- Dimension & room overlays: Displays overall footprint (`12.00 m × 8.00 m`) and room labels (`Living Room`, `Bedroom 1`, `Entrance`, `Bathroom`, `Kitchen`, `Bedroom 2`, plus `Roof Terrace`, `Upper Hall & Stair`, `Master Suite` on Upper Floor) from `ArchitecturalModel.rooms`.

## Real WebGL Architectural Section

In `Section` mode, `UnifiedWebGLRenderer.setClippingPlanes([new THREE.Plane(new THREE.Vector3(0, 0, -1), sectionOffset)])` activates hardware WebGL clipping (`localClippingEnabled = true`) with `THREE.DoubleSide` materials:

- Exposes ground slab, upper floor slab, roof slab, parapet, exterior and interior walls, window openings, and interior staircase.
- Interactive `Section Cut Z` slider (`-3.50 m` to `+3.50 m`) updates the clipping plane in real time.
- Verified in Chromium Playwright (`tests/e2e/architectural-presentation.spec.ts`) by asserting pixel-buffer difference before and after moving the section slider (`Buffer.compare(beforeSection, afterSection) !== 0`).
