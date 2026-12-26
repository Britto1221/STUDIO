# Studio Phase 2K — Browser E2E Report

## Command & Result

- Command: `npx playwright test tests/e2e/phase2k-artifact-viewer.spec.ts --project=desktop`
- Exit Code: `EXIT_PW=0`
- Result: `1 passed (2.4m)` (including Next.js 16.5.0 production build)

## Test Coverage (`tests/e2e/phase2k-artifact-viewer.spec.ts`)

- Authenticates in the synthetic Studio instance and navigates to `/app`.
- Submits a villa generation request and a dark-roof refinement request through `/api/ask/openAI`.
- Opens the persisted `/app/artifacts/[id]` route and asserts:
  - No `"Loaded 3d_model artifact payload"` placeholder is rendered.
  - `[data-testid="artifact-3d-viewport"]` reaches `data-status="ready"` with `data-paint-hex="#1c2228"` on `v2 (Current)`.
  - Switching to `v1` updates `data-paint-hex="#4a5568"` and re-renders the `v1` villa.
  - Orbit drag, `Zoom In`, `Fit Model`, and `Reset Camera` update `data-camera-state` and re-render the canvas.
  - `Details` tab displays persisted type, category, revision, object count, dimensions, lighting, `paintHex`, and materials.
  - Full page reload preserves the rendered 3D artifact and revisions.

## Screenshots

- `test-results/phase2k/villa-v2-rendered.png`
- `test-results/phase2k/villa-v1-rendered.png`
- `test-results/phase2k/viewer-controls.png`
