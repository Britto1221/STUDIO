# Studio — Functional Capability Matrix

| Feature | Frontend Component | API Endpoint | Backend Service | DB Persistence | Status |
|---|---|---|---|---|---|
| Auth & Session | `/login`, `AuthContext` | `/api/librechat-fe/user`, `/api/auth/*` | `currentUser()`, `requireUser()`, `src/proxy.ts` | Supabase Auth + `profiles` | **PASS** (Playwright + 401 check) |
| Navigation (8 items) | `StudioNavLinks`, `Nav`, `MobileNav` | Client React Router | `/c/*` SPA + `src/proxy.ts` | `localStorage` + URL | **PASS** (Desktop/Tablet/Mobile + Back/Forward) |
| Chat & Streaming | `ChatRoute`, `Landing`, `Header`, `Footer` | `/api/librechat-fe/ask/[endpoint]`, `/abort`, `/convos`, `/messages/[id]` | `handleLibreChatCompletions()`, `appendChatMessage()` | `conversations`, `messages` | **PASS** (Synthetic E2E + Vitest lifecycle) |
| Model Preferences | `Header`, `StudioSettingsPage` | `/api/librechat-fe/models`, `/preferences` | `resolveEffectiveModelPreference()`, `saveModelPreference()` | `model_preferences` | **PASS** (E2E + `phase2d2-durable-preferences.test.ts`) |
| Projects CRUD | `StudioProjectsPage` | `/api/librechat-fe/projects`, `/projects/[projectId]` | Supabase RLS + `listArtifacts()` | `projects`, `conversations`, `artifacts` | **PASS** (Create, Open, Rename, Edit, Delete, Reload) |
| Artifacts & 6 Views | `StudioArtifactsPage`, `StudioArtifactViewerPage`, `ArtifactPresentation`, `Artifact3DViewport` | `/api/librechat-fe/artifacts`, `/artifacts/[artifactId]` | `deriveArchitecturalModel()`, `buildArchitecturalBuildingGroup()`, `UnifiedWebGLRenderer` | `artifacts` (`ScenePlan`, `SceneManifest`, `revisionMeta`) | **PASS** (`v1`/`v2`, 6 views, 404 handling) |
| Creations | `StudioCreationsPage` | `/api/librechat-fe/artifacts` | `listArtifacts()` | `artifacts` | **PASS** (Kind filter + Viewer/Sheet links) |
| References | `StudioReferencesPage` | `/api/librechat-fe/references` | `SEMANTIC_BIM_RULES`, `REFERENCE_BLUEPRINTS` | In-repo BIM catalog | **PASS** (Read-only catalog verified; upload UI is in `/app/projects/[id]/files`) |
| Search | `Search`, `SearchBar` | `/api/search/enable`, `/api/librechat-fe/convos?search=` | `listConversations()` | `conversations` | **PASS** (Enabled + filtered by user RLS) |
| Measure | `/app/measure/[calculator]` | Server/Client actions | 21 architectural calculators | N/A | **PASS** (`phase2f-measure-accuracy.test.ts`, 3 tests) |
| Settings | `StudioSettingsPage` | `/api/librechat-fe/settings`, `/preferences`, `/api/account/export` | `profiles` + `refresh_storage_usage` | `profiles` | **PASS** (Theme, units, display name, model prefs) |
| Live AI / Vision (Workflow F) | `/app/vision`, `ask` | `/api/vision/*`, OpenRouter | `invokeOpenRouterChat()` | `artifacts`, `vision` | **OFFLINE SKIPPED** (`phase2h1-live-openrouter.test.ts` skipped) |
