# Studio — Native LibreChat Difference Audit

## Pinned Upstream Baseline
- Repository: `danny-avila/LibreChat`
- Version: `v0.7.7`
- Commit: `4d04904af36734f3e6703cfb61c183929f9de560`
- Total files in `vendor/librechat/client/src/`: **891** (of which **14** were added or modified for Studio; **877+** remain verbatim upstream).

## Native vs Studio Modification Matrix

| File (`vendor/librechat/client/`) | Classification | Purpose of Modification | Upstream Risk |
|---|---|---|---|
| `index.html` | Modified | Title `Studio`, description, `#27352D` theme-color, `/icon` & `/apple-icon` | Low |
| `vite.config.ts` | Modified | PWA manifest `name`/`short_name: 'Studio'`, `start_url: '/c/new'` | Low |
| `src/main.jsx` | Modified | Imports `./studio-theme.css` | Low |
| `src/studio-theme.css` | Added (Studio) | Non-intrusive Studio brand tokens (`--studio-bg`, `.studio-serif`) | None |
| `src/components/Nav/StudioNavLinks.tsx` | Added (Studio) | `S Studio` badge + 7 Studio links (`Chat`..`Settings`) | None |
| `src/components/Nav/Nav.tsx` | Modified | Mounts `StudioNavLinks`, `clamp(260px,66vw,468px)` mobile drawer, `767px` breakpoint, `aria-hidden` + `pointerEvents` | Low |
| `src/components/Nav/MobileNav.tsx` | Modified | Compact `S Studio` mobile header + `pt-[env(safe-area-inset-top)]` | Low |
| `src/components/Nav/AccountSettings.tsx` | Modified | `onError` avatar fallback to `32×32` circular initials badge | Low |
| `src/components/Chat/Landing.tsx` | Modified | Time-aware personalized greeting (`Good morning/afternoon/evening, <DisplayName>`) | Low |
| `src/components/Chat/Header.tsx` | Modified | Hydrates & persists model selection via `/api/librechat-fe/preferences` | Low |
| `src/components/Chat/Footer.tsx` | Modified | Studio footer text (`Studio — AI Architectural & 3D Design Workspace`) | Low |
| `src/components/Auth/AuthLayout.tsx` | Modified | Studio `/icon` logo & `Studio` fallback title | Low |
| `src/components/Chat/Messages/Content/Markdown.tsx` | Modified | Renders Studio Artifact Preview Card for `/app/artifacts/<id>` links | Low |
| `src/routes/StudioPages.tsx` | Added (Studio) | `Projects`, `Artifacts`, `ArtifactViewer` (`/embed/artifacts/[id]`), `Creations`, `References`, `Settings` | None |
| `src/routes/index.tsx` | Modified | Registers `/c/projects*`, `/c/artifacts*`, `/c/creations`, `/c/references`, `/c/settings` | Low |
