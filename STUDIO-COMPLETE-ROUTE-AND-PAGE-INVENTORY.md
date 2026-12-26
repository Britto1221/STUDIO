# Studio — Complete Route and Page Inventory

## Summary Counts
- **Next.js `page.tsx` routes:** 26 (plus `/c` & `/c/[...slug]` SPA route handlers serving LibreChat v0.7.7 with 10+ React Router client routes)
- **Next.js `route.ts` handlers:** 58
- **Upstream LibreChat client routes (`/c/*`):** `/c/:conversationId?`, `/c/projects`, `/c/projects/:projectId`, `/c/artifacts`, `/c/artifacts/:artifactId`, `/c/creations`, `/c/references`, `/c/settings`, `/search`, `/share/:shareId`, `/login`, `/register`, `/forgot-password`, `/reset-password`

## Next.js App Router Pages (`src/app/`)

| Page Name | Route | Source File | Layout | Origin | Primary APIs / DB | Status |
|---|---|---|---|---|---|---|
| Root Redirect | `/` | `src/app/page.tsx` | `RootLayout` | Studio | `requireUser()` -> `/app` | Verified |
| Login | `/login` | `src/app/login/page.tsx` | `RootLayout` | Studio | Supabase Auth | Verified |
| Reset Password | `/reset-password` | `src/app/reset-password/page.tsx` | `RootLayout` | Studio | Supabase Auth | Verified |
| About / Privacy / Terms | `/about`, `/privacy`, `/terms` | `src/app/{about,privacy,terms}/page.tsx` | `RootLayout` | Studio | Static | Verified |
| App Chat Home (Transitional) | `/app` | `src/app/app/page.tsx` | `AppShell` | Studio (`LibreChatStudioShell`) | `/api/librechat-fe/*` | Verified (Transitional) |
| Projects List | `/app/projects` | `src/app/app/projects/page.tsx` | `AppShell` | Studio | `listProjects()`, `projects` | Verified |
| Project Detail + 4 Tabs | `/app/projects/[id]{,/feedback,/files,/notes,/specifications}` | `src/app/app/projects/[id]/**/page.tsx` | `AppShell` + Project Layout | Studio | `projects`, `project_*`, Storage | Verified |
| Artifacts Library | `/app/artifacts` | `src/app/app/artifacts/page.tsx` | `AppShell` | Studio | `listArtifacts()`, `artifacts` | Verified |
| Artifact Viewer | `/app/artifacts/[id]` | `src/app/app/artifacts/[id]/page.tsx` | `AppShell` | Studio (`ArtifactPresentation`) | `artifacts` | Verified |
| Embedded Artifact Viewer | `/embed/artifacts/[id]` | `src/app/embed/artifacts/[id]/page.tsx` | `RootLayout` | Studio (`ArtifactPresentation`) | `artifacts` | Verified |
| Creations & Jury Sheet | `/app/creations`, `/app/creations/[id]/sheet` | `src/app/app/creations/**/page.tsx` | `AppShell` | Studio | `artifacts` | Verified |
| References | `/app/references` | `src/app/app/references/page.tsx` | `AppShell` | Studio | `reference-index.ts` | Verified |
| Search | `/app/search` | `src/app/app/search/page.tsx` | `AppShell` | Studio | `conversations`, `projects`, `artifacts` | Verified |
| Settings | `/app/settings` | `src/app/app/settings/page.tsx` | `AppShell` | Studio | `profiles`, `/api/account/export` | Verified |
| Vision & Session | `/app/vision`, `/app/vision/[sessionId]` | `src/app/app/vision/**/page.tsx` | `AppShell` | Studio | `/api/vision/*`, `vision_*` | Partial (live Vision 503) |
| Measure & Calculators | `/app/measure`, `/app/measure/[calculator]` | `src/app/app/measure/**/page.tsx` | `AppShell` | Studio | 21 calculators | Verified |
| Architecture Lab | `/app/architecture-lab` | `src/app/app/architecture-lab/page.tsx` | `AppShell` | Studio | `@pascal-app/*` | Partial / Legacy lab |

## LibreChat SPA Routes (`/c/*` via `vendor/librechat/client/src/routes/index.tsx`)

| Page Name | Route | Source File | Origin | Primary APIs | Status |
|---|---|---|---|---|---|
| Native LibreChat Chat | `/c/:conversationId?` | `ChatRoute.tsx`, `Landing.tsx`, `Header.tsx` | Upstream LibreChat + Studio hooks | `/api/librechat-fe/*` | Verified |
| Native LibreChat Search | `/search` | `Search.tsx` | Upstream LibreChat | `/api/librechat-fe/convos?search=` | Verified |
| LibreChat Studio Projects | `/c/projects`, `/c/projects/:projectId` | `StudioPages.tsx` | Studio in LibreChat | `/api/librechat-fe/projects*` | Verified |
| LibreChat Studio Artifacts | `/c/artifacts`, `/c/artifacts/:artifactId` | `StudioPages.tsx` + `/embed/artifacts/[id]` | Studio in LibreChat | `/api/librechat-fe/artifacts*` | Verified |
| LibreChat Studio Creations | `/c/creations` | `StudioPages.tsx` | Studio in LibreChat | `/api/librechat-fe/artifacts` | Verified |
| LibreChat Studio References | `/c/references` | `StudioPages.tsx` | Studio in LibreChat | `/api/librechat-fe/references` | Verified |
| LibreChat Studio Settings | `/c/settings` | `StudioPages.tsx` | Studio in LibreChat | `/api/librechat-fe/settings`, `/preferences` | Verified |
