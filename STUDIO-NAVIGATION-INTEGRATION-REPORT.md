# Studio — Navigation Integration Report

## Integrated Studio Destinations Inside LibreChat

Integrated into `vendor/librechat/client/src/components/Nav/StudioNavLinks.tsx`, `Nav.tsx`, `routes/index.tsx`, and `routes/StudioPages.tsx` using React Router `<Link>` navigation:

1. **Chat** (`/c/new` and `/c/:conversationId?`) — Native LibreChat `ChatRoute`
2. **Search** (`/search`) — Native LibreChat `Search`
3. **Projects** (`/c/projects` and `/c/projects/:projectId`) — Backed by `/api/librechat-fe/projects` & `/api/librechat-fe/projects/[projectId]`
4. **Artifacts** (`/c/artifacts` and `/c/artifacts/:artifactId`) — Backed by `/api/librechat-fe/artifacts` & `/api/librechat-fe/artifacts/[artifactId]`, embedding Studio's 6-view architectural viewer (`/embed/artifacts/:id`)
5. **Creations** (`/c/creations`) — Studio 3D models, sheets, and jury sheet links
6. **References** (`/c/references`) — Backed by `/api/librechat-fe/references` (`SEMANTIC_BIM_RULES` & `REFERENCE_BLUEPRINTS`)
7. **Settings** (`/c/settings`) — Backed by `/api/librechat-fe/preferences`, `/api/librechat-fe/models`, `/api/librechat-fe/settings`, and `/api/account/export`

On mobile (`390×844`), all 7 destinations are accessed through LibreChat's native hamburger drawer (`MobileNav` -> `Nav`), with zero custom bottom-bar overrides and zero horizontal overflow.
