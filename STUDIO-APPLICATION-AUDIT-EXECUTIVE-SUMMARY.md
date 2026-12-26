# STUDIO — APPLICATION AUDIT EXECUTIVE SUMMARY

1. **Dashboards:** 1 full dashboard (`/app` Home via `ChatWorkspace`).
2. **Workspaces:** 4 feature workspaces (`Measure`, `Projects`, `Vision`, `Creations`) + 3 embedded viewers on `/app` + 1 experimental (`/app/architecture-lab`).
3. **Duplicate Interfaces:** 3 separate 3D viewers (`FullScreenArtifactViewer`, `MonumentViewer`, `UnifiedObject3DViewer`) and local-only `localStorage` persistence in `UnifiedObject3DViewer` vs Supabase `artifacts`.
4. **Competing Shells:** No — `AppShell` (`src/components/shell/app-shell.tsx`) is the single authoritative shell for `/app/*`.
5. **Why 3D Viewer is on Home:** Embedded in `ChatWorkspace` during Phase 4.3 for `/app` WebGL integration.
6. **AI-Driven 3D:** `UnifiedObject3DViewer` currently uses deterministic regex dispatch (`buildAssemblyFromPrompt()`) to 3 procedural builders; live Claude `planSceneWithClaude()` is blocked by missing `ANTHROPIC_API_KEY`.
7. **Verification:** `npx tsc --noEmit` passed (`EXIT_TSC=0`). No files were deleted or restructured.
