# Studio — Complete Audit Executive Summary

## Direct Answers to the 16 Audit Questions

1. **How many actual routes exist?** **26** Next.js `page.tsx` routes + **58** Next.js `route.ts` handlers + **14** React Router routes inside LibreChat `/c/*`.
2. **How many user-facing pages exist?** **26** Next.js pages (`/login`, `/reset-password`, `/about`, `/privacy`, `/terms`, `/app`, `/app/projects*` (6), `/app/artifacts*` (2), `/app/creations*` (2), `/app/measure*` (2), `/app/vision*` (2), `/app/references`, `/app/search`, `/app/settings`, `/app/architecture-lab`, `/embed/artifacts/[id]`, `/`) plus **7** Studio SPA views inside LibreChat (`/c/*`, `/c/projects*`, `/c/artifacts*`, `/c/creations`, `/c/references`, `/c/settings`, `/search`).
3. **How many major components exist?** **799** files across `src/components/`, `src/features/`, and `src/lib/`, plus **891** files in `vendor/librechat/client/src/`.
4. **How many independent UI/design systems exist?** **3** (Studio Stationery `#FFF9F2`/`DM Sans`/`Fraunces`, Architectural Presentation Board `#F7F6F0`/`#27352D`, and Upstream LibreChat v0.7.7 `Inter`/Radix) + **1** transitional shell (`LibreChatStudioShell`).
5. **Which pages use native LibreChat?** `/c/:conversationId?`, `/search`, and LibreChat's `Root`/`Nav`/`MobileNav`/`Landing`/`Header`/`Footer`/`AccountSettings` shell.
6. **Which pages are custom Studio implementations?** All `/app/*` pages, `/embed/artifacts/[id]`, and `StudioPages.tsx` (`/c/projects*`, `/c/artifacts*`, `/c/creations`, `/c/references`, `/c/settings`).
7. **Which features are duplicated?** Navigation shells (`AppShell` vs `Root`/`Nav`), module pages (`/app/*` vs `/c/*`), and LibreChat API routes (root `/api/*` vs `/api/librechat-fe/*`).
8. **Which workflows are fully functional?** Auth, Chat + Streaming + Cancellation, AI-to-3D (`ScenePlan` -> `SceneManifest` -> `UnifiedWebGLRenderer`), Revisions (`v1`/`v2`), Projects CRUD (`/c/projects*` + `/app/projects*`), Artifacts 6-view viewer, Creations, Measure (21 calculators), Search, and Settings/Model Preferences.
9. **Which workflows are only partially functional?** References in `/c/references` (read-only BIM catalog; file upload lives in `/app/projects/[id]/files`), and live Vision (externally blocked by upstream Nvidia HTTP 503).
10. **Which features are disconnected or unused?** `pavilion-builder.ts` (superseded by `architectural-model.ts`) and `/app/architecture-lab` (`@pascal-app` standalone lab).
11. **Which pages should remain?** `/login`, `/reset-password`, `/about`, `/privacy`, `/terms`, `/c/*` (Chat, Search, Projects, Artifacts, Creations, References, Settings), `/embed/artifacts/[id]`, `/app/measure/*`, `/app/vision/*`, `/app/creations/[id]/sheet`.
12. **Which pages should be merged?** `/app/{projects,artifacts,creations,references,settings,search}` into the unified `/c/*` LibreChat routes (bringing `/app/projects/[id]/*` sub-tabs into `/c/projects/:projectId`).
13. **Which implementations should be replaced?** `LibreChatStudioShell` (`/app`) replaced by direct `/c/new` routing upon explicit cutover approval.
14. **Which code can safely be removed (post-cutover)?** `LibreChatStudioShell`, `AppShell` (once all `/app/*` routes are migrated), duplicate root `/api/*` LibreChat wrappers, and `pavilion-builder.ts`.
15. **What should the final Studio architecture look like?** One unified LibreChat v0.7.7 frontend branded as Studio, powered by Next.js `/api/librechat-fe/*`, Supabase Auth + PostgreSQL (RLS), OpenRouter centralized gateway, `ArchitecturalModel`, and `UnifiedWebGLRenderer`.
16. **What is the safest order of implementation?** (1) Remote Supabase + Railway verification -> (2) Port `/app/projects/[id]/*` sub-tabs into `/c/projects/:projectId` -> (3) Cut over `/app` -> `/c/new` -> (4) Consolidate duplicate APIs -> (5) Remove `LibreChatStudioShell` and legacy modules.
