# Studio — AI and 3D Engine Audit

## Authoritative AI & 3D Pipeline
1. **Model Registry & Gateway (`src/lib/openrouter/registry.ts`, `src/lib/openrouter/continuity.ts`):**
   - Centralized server-side `OPENROUTER_API_KEY` (no browser exposure, no BYOK).
   - Registry includes `Luna 6`, `Sol 6.2`, `Sonnet 5.6`, `Opus 5.6`, `Haiku 5.6` (with `openrouterModelId: null` pending catalogue IDs) and 5 verified free OpenRouter models (`Nemotron 3.5 Super VL` verified live).
2. **3D Engine (`src/lib/3d-engine/`):**
   - `scene-plan.ts`: Zod schema for `ScenePlan`.
   - `architectural-model.ts`: `deriveArchitecturalModel()`, `validateArchitecturalCompleteness()`, `buildArchitecturalBuildingGroup()` (multi-story residential building with walls, partitions, openings, stairs, terrace, optional landscaping, and `EdgesGeometry` outlines).
   - `assembly-dispatcher.ts`: Routes `vehicle` -> `vehicle-builder.ts`, `furniture` -> `furniture-builder.ts`, `residential-architecture` / `architectural-interior` -> `architectural-model.ts`.
   - `unified-renderer.ts`: `UnifiedWebGLRenderer` (single WebGL renderer supporting headless PNG export, interactive `OrbitControls`, orthographic `Front`/`Side`/`Plan`, and real `THREE.Plane` `Section` clipping).
3. **Disconnected / Legacy Generation Paths Found:**
   - `pavilion-builder.ts` is retained as a legacy module (superseded by `architectural-model.ts` in `assembly-dispatcher.ts`).
   - `src/app/app/architecture-lab/page.tsx` (`@pascal-app/*`) is separate from the `ScenePlan` -> `UnifiedWebGLRenderer` pipeline.
   - `/api/ask/[endpoint]/route.ts` synthesizes deterministic `ScenePlan` metadata when saving a `3d_model` artifact from a streamed text reply unless the coordinator explicitly emits a structured `ScenePlan` JSON payload.
