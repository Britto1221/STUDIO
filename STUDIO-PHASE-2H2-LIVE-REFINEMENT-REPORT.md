# STUDIO — PHASE 2H.2 LIVE REFINEMENT REPORT

## 1. Live Refinement (`tests/e2e/phase2h2-live-webgl.spec.ts`)
- **Input:** Live `villaPlan` JSON + `"Improve the exterior materials, darken the roof, and enhance lighting while preserving the existing building geometry and overall dimensions."`
- **Validation:** `refinedScore=1`, `ScenePlan` + `SceneManifest` valid.
- **WebGL Render (`test-results/phase2h2/live-villa-refined-webgl.png`):** Darker roof (`#1c2228`) with preserved pavilion geometry and dimensions.
- **Revision Persistence:** `v1 -> v2` revision persistence and `/app/artifacts/[id]` reopening verified in `phase2g-ai-to-3d.spec.ts`.
