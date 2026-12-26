# STUDIO — UNIFIED ARCHITECTURE RECOMMENDATION

## 1. Recommended Unified Structure
- **One Application Shell:** `AppShell` (`src/components/shell/app-shell.tsx`) remains authoritative.
- **Dedicated 3D Studio Route:** Move `UnifiedObject3DViewer` out of `ChatWorkspace` into a dedicated `/app/studio` (or `/app/creations`) workspace route, while keeping a deep-link/open-in-studio action from Home chat.
- **Auto-Framing Camera:** Compute bounding-box-based camera distance in `UnifiedWebGLRenderer` so vehicles, chairs, and pavilions are all framed cleanly.
- **Unified Persistence:** Save general-purpose `SceneManifest` / `ScenePlan` payloads to Supabase `artifacts` alongside architectural `Geometry`.

## 2. Safe Cleanup Roadmap
- **P0:** Keep `AppShell` + `ChatWorkspace` intact; fix `UnifiedObject3DViewer` camera auto-framing.
- **P1:** Promote `UnifiedObject3DViewer` to `/app/studio` and add `Studio` to `NAV` (`src/components/shell/nav.ts`).
- **P2:** Connect `/app/studio` persistence to Supabase `artifacts` and `planSceneWithClaude()` when `ANTHROPIC_API_KEY` is present.
- **P3:** Consolidate `FullScreenArtifactViewer`, `MonumentViewer`, and `UnifiedObject3DViewer` onto `UnifiedWebGLRenderer`.
