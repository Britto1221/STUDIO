# STUDIO — UI DUPLICATION REPORT

## 1. 3D Viewers (3 Implementations)
- `FullScreenArtifactViewer` (`src/components/chat/artifact-viewer.tsx`) — architectural `Geometry` viewer.
- `MonumentViewer` (`src/components/chat/monument-viewer.tsx`) — monument-specific viewer.
- `UnifiedObject3DViewer` (`src/components/chat/unified-object-viewer.tsx`) — general-purpose `UnifiedWebGLRenderer` viewer embedded in `ChatWorkspace`.

## 2. Persistence
- Chat & architectural artifacts persist to Supabase (`conversations`, `artifacts`, `projects`).
- `UnifiedObject3DViewer` currently persists to `window.localStorage` (`studio.general3d.vehicle.state.v1`), disconnected from Supabase `projects`/`artifacts`.

## 3. Navigation
- `AppShell` (`src/components/shell/app-shell.tsx`) is the single authoritative shell for `/app/*`, but `/app/creations`, `/app/references`, and `/app/architecture-lab` are omitted from `src/components/shell/nav.ts`.
