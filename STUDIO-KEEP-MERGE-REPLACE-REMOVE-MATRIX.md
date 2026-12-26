# Studio — KEEP / MERGE / REPLACE / REMOVE Matrix

| System / Route / Component | Decision | Exact Paths | Rationale & Risks |
|---|---|---|---|
| Upstream LibreChat Chat UI (`/c/*`) | **KEEP** | `vendor/librechat/client/`, `src/app/c/[...slug]/route.ts` | Native LibreChat v0.7.7 UI + Studio rebranding & module routes verified across 6 viewports. |
| Architectural Artifact Viewer | **KEEP** | `src/components/artifacts/artifact-{presentation,3d-viewport}.tsx`, `src/app/embed/artifacts/[id]/page.tsx` | Single `UnifiedWebGLRenderer` + 6-view architectural presentation board. |
| 3D Engine & `ArchitecturalModel` | **KEEP** | `src/lib/3d-engine/{architectural-model,assembly-dispatcher,vehicle-builder,furniture-builder,unified-renderer,scene-plan,pipeline}.ts` | Verified offline + live OpenRouter + Chromium WebGL. |
| Studio Backend & Supabase Persistence | **KEEP** | `src/features/chat/store.ts`, `revisions.ts`, `src/features/projects/*`, `src/features/librechat-integration/*`, `supabase/migrations/*` | Single source of truth for auth, RLS, conversations, projects, artifacts, and model preferences. |
| Measure Calculators (21) | **KEEP (Mount in LibreChat or link)** | `src/app/app/measure/**`, `src/features/calculators/*` | All 21 calculators verified (`phase2f-measure-accuracy.test.ts`). |
| Vision & Jury Sheet Workflows | **KEEP / MERGE** | `src/app/app/vision/**`, `src/app/app/creations/[id]/sheet/page.tsx`, `src/app/api/vision/*` | Preserve functionality; expose cleanly from LibreChat Creations/Project detail once `/app` cutover is approved. |
| `/app/projects*`, `/app/artifacts*`, `/app/creations`, `/app/references`, `/app/settings`, `/app/search` | **MERGE** (into `/c/*` post-cutover) | `src/app/app/{projects,artifacts,creations,references,settings,search}/**` | Consolidate duplicated Next.js pages into `/c/*` LibreChat SPA routes after explicit cutover approval; keep `/app/projects/[id]/*` sub-tabs until ported. |
| `LibreChatStudioShell` (`/app`) | **REPLACE** (on cutover approval) | `src/components/librechat/librechat-studio-shell.tsx`, `src/app/app/page.tsx` | Transitional shell; replace with direct `/c/new` cutover only when explicitly approved. |
| Duplicated Root `/api/*` vs `/api/librechat-fe/*` | **MERGE** | `src/app/api/{ask,convos,messages,config,endpoints,models,user}/**` vs `src/app/api/librechat-fe/**` | Consolidate duplicate route wrappers after verifying no external callers depend on root `/api/*`. |
| `pavilion-builder.ts` & `/app/architecture-lab` | **INVESTIGATE / REMOVE** | `src/lib/3d-engine/pavilion-builder.ts`, `src/app/app/architecture-lab/page.tsx` | `pavilion-builder.ts` is superseded by `architectural-model.ts`; `architecture-lab` is an isolated `@pascal-app` sandbox. |
