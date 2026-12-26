# Studio — LibreChat Unified UI Architecture Report

## Unified Application Architecture

Studio's upstream LibreChat v0.7.7 frontend (`vendor/librechat/client/`) was transformed into a complete Studio application shell rather than embedding LibreChat inside a separate dashboard:

- **Single Shell (`Root.tsx` + `Nav.tsx` + `MobileNav.tsx` + `StudioMobileBottomNav`):**
  - Desktop: Collapsible LibreChat sidebar (`Nav.tsx` + `NavToggle`) housing Studio branding, primary navigation (`Chat`, `Search`, `Projects`, `Artifacts`, `Creations`, `References`, `Settings`), native LibreChat `Conversations` history, `NewChat`, `SearchBar`, and `AccountSettings` (user profile & logout).
  - Mobile (`390×844`): Compact Studio header (`MobileNav.tsx`) with hamburger drawer toggle and New Chat action, plus persistent bottom navigation (`StudioMobileBottomNav`) for `Chat`, `Projects`, and `Artifacts`.
- **Client Routing (`vendor/librechat/client/src/routes/index.tsx`):**
  - `/c/:conversationId?` — Native LibreChat `ChatRoute` connected to Studio's architectural coordinator and generation pipeline.
  - `/search` — Native LibreChat `Search` route.
  - `/c/projects` & `/c/projects/:projectId` — Studio Projects inside LibreChat.
  - `/c/artifacts` & `/c/artifacts/:artifactId` — Studio Artifacts library & embedded 6-view Architectural Viewer (`/embed/artifacts/:id`).
  - `/c/creations` — Studio Creations & jury sheet links.
  - `/c/references` — Semantic BIM Modelling Rules & Typological Blueprints.
  - `/c/settings` — Model preferences (`Conversation > Workspace > Global default`), account profile, storage/export, and budget controls.
- **Zero Duplicate Backend / Storage:**
  - All new `/api/librechat-fe/*` endpoints (`projects`, `projects/[projectId]`, `artifacts`, `artifacts/[artifactId]`, `references`, `settings`) read/write directly through Studio's existing Supabase PostgreSQL tables, RLS policies, `listArtifacts`, `filterRevisionsForArtifact`, and `resolveEffectiveModelPreference` / `saveModelPreference`.
- **Production Safety Preserved:**
  - `/app` remains on `LibreChatStudioShell` until explicit cutover approval.
  - No MongoDB, Express backend, or duplicate auth/storage systems were introduced.
