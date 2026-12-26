# Studio — LibreChat Unified UI Implementation Report

## Modified & Added Files

### Upstream LibreChat Frontend (`vendor/librechat/client/src/`)
- `studio-theme.css` (new): Warm off-white (`#F7F6F0`), charcoal (`#1E2621`), deep forest-green (`#27352D`) active states, serif architectural heading helper (`.studio-serif`).
- `main.jsx` (modified): Imports `./studio-theme.css`.
- `components/Nav/StudioNavLinks.tsx` (new): `StudioNavLinks` sidebar destination links and `StudioMobileBottomNav` (`Chat`, `Projects`, `Artifacts`).
- `components/Nav/Nav.tsx` (modified): Mounts `<StudioNavLinks onNavigate={itemToggleNav} />` inside LibreChat's collapsible sidebar.
- `components/Nav/MobileNav.tsx` (modified): Compact Studio mobile header branding.
- `routes/Root.tsx` (modified): Mounts `<StudioMobileBottomNav />` in LibreChat's root layout.
- `routes/StudioPages.tsx` (new): `StudioProjectsPage`, `StudioArtifactsPage`, `StudioArtifactViewerPage`, `StudioCreationsPage`, `StudioReferencesPage`, `StudioSettingsPage`.
- `routes/index.tsx` (modified): Registers `/c/projects`, `/c/projects/:projectId`, `/c/artifacts`, `/c/artifacts/:artifactId`, `/c/creations`, `/c/references`, `/c/settings` inside `Root`.
- `components/Chat/Messages/Content/Markdown.tsx` (modified): Renders Studio Artifact Preview Cards linking to `/c/artifacts/:artifactId` inside chat messages.

### Studio Backend & Next.js Host (`src/` & `next.config.ts`)
- `src/app/api/librechat-fe/projects/route.ts` (new)
- `src/app/api/librechat-fe/projects/[projectId]/route.ts` (new)
- `src/app/api/librechat-fe/artifacts/route.ts` (new)
- `src/app/api/librechat-fe/artifacts/[artifactId]/route.ts` (new)
- `src/app/api/librechat-fe/references/route.ts` (new)
- `src/app/api/librechat-fe/settings/route.ts` (new)
- `src/app/embed/artifacts/[id]/page.tsx` (new): Layout-free embedded viewer route for LibreChat's `/c/artifacts/:id` iframe.
- `next.config.ts` & `src/proxy.ts` (modified): Same-origin framing (`frame-ancestors 'self'`, `X-Frame-Options: SAMEORIGIN`) and auth protection for `/embed/artifacts/:path*`.

### Build Output
- Built in WSL2 (`~/lc-wsl/client`, `npm run build` -> `EXIT_LC_BUILD=0`, `5236 modules transformed`) and synced to `vendor/librechat/client/dist/`.
