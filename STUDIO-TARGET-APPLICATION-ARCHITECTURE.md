# Studio — Target Application Architecture

## Target Unified Architecture
- **Single Application Shell:** Upstream LibreChat v0.7.7 (`vendor/librechat/client/`) branded as **Studio**, served at `/` / `/c/*` with native desktop collapsible sidebar and native mobile drawer (`clamp(260px, 66vw, 468px)`).
- **Primary Navigation (6–7 Destinations):**
  1. **Chat** (`/c/new`, `/c/:conversationId?`) — Native LibreChat `ChatRoute` + Studio Artifact Preview Cards.
  2. **Projects** (`/c/projects`, `/c/projects/:projectId`) — Native Studio module inside LibreChat (with project tasks/files/notes/specs tabs migrated from `/app/projects/[id]/*`).
  3. **Artifacts** (`/c/artifacts`, `/c/artifacts/:artifactId`) — Embeds `ArtifactPresentation` + `Artifact3DViewport` (`/embed/artifacts/[id]`) with `3D`, `Front`, `Side`, `Plan`, `Section`, `Rooms`, `Details`, and revisions.
  4. **Creations** (`/c/creations`) — Filterable gallery of 3D models, sheets, palettes, and documents (linking to Viewer & Jury Sheets).
  5. **References** (`/c/references`) — BIM rules, typological blueprints, and project reference upload integration.
  6. **Settings** (`/c/settings`) — Model preferences (`Conversation > Workspace > Global default`), theme, units, account export, and budget limits.
  *(Plus native LibreChat `Search` at `/search`.)*
- **Single Backend Authority:** Next.js App Router API routes (`/api/librechat-fe/*`) -> Supabase Auth + PostgreSQL (RLS) + `OPENROUTER_API_KEY` gateway + `UnifiedWebGLRenderer`.
