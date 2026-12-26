# STUDIO — DASHBOARD AND WORKSPACE AUDIT

## Summary Counts
- **Total full dashboards:** 1 (`/app` Home via `ChatWorkspace`)
- **Total feature workspaces:** 4 (`Measure`, `Projects Workspace`, `Vision`, `Creations`)
- **Total embedded workspaces:** 3 (`UnifiedObject3DViewer`, `FullScreenArtifactViewer`, `MonumentViewer` inside `ChatWorkspace`)
- **Total standalone tools:** 1 (`/app/measure/[calculator]`)
- **Total legacy interfaces:** 0
- **Total experimental interfaces:** 1 (`/app/architecture-lab`)
- **Total duplicate implementations:** 2 (3D viewers: `FullScreenArtifactViewer` + `MonumentViewer` + `UnifiedObject3DViewer`; architectural lab vs `/app/vision` & `/app`)
- **Total broken or orphaned routes:** 3 unlisted in primary `NAV` (`/app/creations`, `/app/references`, `/app/architecture-lab`)

## Definitive Inventory Table
| # | Interface | Route | Component | Classification | Status | Duplicate |
|---|---|---|---|---|---|---|
| 1 | Home / Chat Studio | `/app` | `ChatWorkspace` | Full Dashboard | Active | No |
| 2 | 3D Studio (Embedded) | `/app` | `UnifiedObject3DViewer` | Embedded Workspace | Active (Phase 4.3/4.4) | Partial (`FullScreenArtifactViewer`) |
| 3 | Architectural 3D Viewer | `/app` | `FullScreenArtifactViewer` | Embedded Workspace | Active | Partial (`UnifiedObject3DViewer`) |
| 4 | Monument Viewer | `/app` | `MonumentViewer` | Embedded Workspace | Active | Partial |
| 5 | Measure | `/app/measure` | Measure page | Feature Workspace | Active | No |
| 6 | Measure Calculator | `/app/measure/[calculator]` | Calculator page | Standalone Tool | Active | No |
| 7 | Project Workspace | `/app/projects` & `[id]/*` | Projects pages | Feature Workspace | Active | No |
| 8 | Vision Workspace | `/app/vision` & `[sessionId]` | Vision pages | Feature Workspace | Active | No |
| 9 | Creations | `/app/creations` | Creations page | Feature Workspace | Unlisted in `NAV` | No |
| 10 | References | `/app/references` | References page | Feature Workspace | Unlisted in `NAV` | No |
| 11 | Architecture Lab | `/app/architecture-lab` | Architecture Lab | Experimental | Unlisted in `NAV` | Partial (`/app/vision`) |
| 12 | Settings | `/app/settings` | `ClaudeConfigPanel` | Feature Workspace | Active | No |
