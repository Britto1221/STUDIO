# Studio — Component and Dependency Inventory

## Repository Scale
- `src/components/`, `src/features/`, `src/lib/`: **799 files**
- `vendor/librechat/client/src/`: **891 files** (LibreChat v0.7.7, commit `4d04904af36734f3e6703cfb61c183929f9de560`)
- Key runtime dependencies (`package.json`): `next@16.5.0`, `react@19.3.1`, `@supabase/ssr`, `@supabase/supabase-js`, `three@^0.187.0`, `@react-three/fiber`, `@react-three/drei`, `@pascal-app/core|nodes|viewer`, `three-gpu-pathtracer`, `three-mesh-bvh`, `@google/genai`, `@techstark/opencv-js`, `sharp`, `jspdf`, `zod`.

## Major Component Groups
1. **Application Shells:**
   - `src/components/shell/app-shell.tsx` (`AppShell` + `src/components/shell/nav.ts`) — Studio Next.js shell (`/app/*`).
   - `src/components/librechat/librechat-studio-shell.tsx` (`LibreChatStudioShell`) — Transitional iframe/shell on `/app`.
   - `vendor/librechat/client/src/routes/Root.tsx` (`Root`, `Nav`, `MobileNav`, `StudioNavLinks`) — Native LibreChat v0.7.7 shell (`/c/*`).
2. **Artifact & 3D Presentation:**
   - `src/components/artifacts/artifact-presentation.tsx` (`ArtifactPresentation`) — 6-view architectural presentation board (`3D`, `Front`, `Side`, `Plan`, `Section`, `Rooms`, `Details`).
   - `src/components/artifacts/artifact-3d-viewport.tsx` (`Artifact3DViewport`) — Interactive `OrbitControls`, `UnifiedWebGLRenderer`, orthographic cameras, WebGL `THREE.Plane` section clipping.
3. **3D Engine (`src/lib/3d-engine/`):**
   - `scene-plan.ts`, `architectural-model.ts`, `assembly-dispatcher.ts`, `vehicle-builder.ts`, `furniture-builder.ts`, `pavilion-builder.ts`, `procedural-assembly.ts`, `pipeline.ts`, `unified-renderer.ts`, `quality-evaluator.ts`, `visual-evaluator.ts`, `semantic-critique.ts`, `refinement-loop.ts`.
4. **AI & LibreChat Integration (`src/features/librechat-integration/`, `src/lib/openrouter/`, `src/lib/agent/`):**
   - `adapter.ts`, `completions-handler.ts`, `proxy.ts`, `identity.ts`, `model-preferences.ts`, `active-generations.ts`, `serve-dist.ts`, `src/lib/openrouter/registry.ts`, `src/lib/openrouter/continuity.ts`, `coordinator.ts`, `budget.ts`, `budget-ledger.ts`.
5. **Domain Modules (`src/features/`):**
   - `projects/` (queries, actions, schemas, UI tabs), `calculators/` (21 Measure calculators), `vision/` (drawing analysis, sheets, `@pascal-app` exports), `settings/`, `auth/`, `chat/` (`store.ts`, `revisions.ts`).
