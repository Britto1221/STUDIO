# STUDIO — 3D WORKSPACE INTEGRATION AUDIT

## 1. Why the 3D Viewer Appears on Home (`/app`)
`UnifiedObject3DViewer` was embedded into `ChatWorkspace` (`src/components/chat/chat-workspace.tsx`) during Phase 4.3 as the fastest path to real `/app` WebGL integration without creating a separate unauthenticated demo route.

## 2. Is Current 3D Generation AI-Driven?
- **In `UnifiedObject3DViewer`:** No. `Generate 3D` calls `buildAssemblyFromPrompt()` (`src/lib/3d-engine/assembly-dispatcher.ts`), which uses regex keyword matching (`inferCategoryFromPrompt()`) to dispatch to 3 predefined procedural builders (`buildSportsCoupeAssembly`, `buildLoungeChairAssembly`, `buildPavilionAssembly`).
- **AI Pipeline:** `planSceneWithClaude()` (`src/lib/3d-engine/pipeline.ts`) exists for live Claude `ScenePlan` generation, but `ANTHROPIC_API_KEY` is not configured in the environment.

## 3. Framing & Pavilion Close-Up
`UNIFIED_CAMERA_PRESETS["front-three-quarter"]` is fixed at `[4.1, 1.55, 4.5]` (tuned for a 4.5m car), so a larger 7.2m × 5.4m pavilion appears zoomed-in on its front columns.
