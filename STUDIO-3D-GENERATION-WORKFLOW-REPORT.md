# STUDIO — 3D GENERATION WORKFLOW REPORT

## 1. Architectural & General-Purpose 3D Pipelines
- **Verified Offline Engine (`npx vitest run tests/unit/3d-engine` — 30 files, 65 tests passed):**
  - Multi-category generation (architecture, vehicle, furniture): `phase44-multi-category.test.ts`.
  - Sports coupe procedural 3D generation & 3-view rendering: `general-vehicle-generation.test.ts`.
  - Luna 6 villa ScenePlan execution & PNG rendering: `luna6-villa-execution.test.ts`.
  - Unified WebGL renderer & regression: `unified-renderer.test.ts`, `renderer-regression.test.ts`, `production-webgl-rendering.test.ts`.
  - Multi-workflow sequential/concurrent stress & error recovery: `multi-workflow.test.ts`, `offline-audit.test.ts`.
- **Blocked:** Live AI-generated ScenePlan execution (`OPENROUTER_API_KEY=False`).
