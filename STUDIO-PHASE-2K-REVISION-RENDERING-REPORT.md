# Studio Phase 2K — Revision Rendering Report

## Revision Lineage & Visual Differentiation

Verified in `tests/e2e/phase2k-artifact-viewer.spec.ts` against `/app/artifacts/[id]`:

1. Initial prompt (`"Create a luxury modern villa with a slate roof"`) persisted `v1` with `paintHex: "#4a5568"`.
2. Refinement prompt (`"Make the villa roof darker charcoal"`) persisted `v2` (`parentId` linked to `v1`, `revisionMeta.revisionNumber: 2`, `SceneManifest.version: 1`) with `paintHex: "#1c2228"`.
3. Opening `/app/artifacts/<id>` loaded `v2 (Current)` by default with `data-paint-hex="#1c2228"` and rendered the dark-roof villa (`test-results/phase2k/villa-v2-rendered.png`).
4. Clicking `v1` switched the active revision, updated `data-paint-hex="#4a5568"`, updated the `Details` metadata panel, and re-rendered the original slate-roof villa (`test-results/phase2k/villa-v1-rendered.png`).
5. Reloading the page preserved persisted `ScenePlan`, `SceneManifest`, `paintHex`, and revision history.
