# Studio — Safe Refactoring and Migration Plan

*(For future execution after explicit user approval — NO code modified in this audit)*

1. **Stage 1 — Verify External Infra:** Run remote Supabase migration `20261210000035_model_preferences.sql` and Railway staging deployment once credentials are supplied.
2. **Stage 2 — Port Remaining `/app/projects/[id]/*` Sub-Tabs & Measure/Vision Links:** Add Tasks, Notes, Files/References, and Specifications tabs to `StudioProjectsPage` (`/c/projects/:projectId`), and link Measure/Vision tools from LibreChat's navigation or project workspace.
3. **Stage 3 — Production Cutover (`/app` -> `/c/new`):** When approved, redirect `/app` to `/c/new` and retire `LibreChatStudioShell` (`src/components/librechat/librechat-studio-shell.tsx`) and `AppShell` (`src/components/shell/app-shell.tsx`).
4. **Stage 4 — API Consolidation:** Deduplicate root `/api/{ask,convos,messages,config,endpoints,models,user}` vs `/api/librechat-fe/*` after confirming all LibreChat client calls target `/api/librechat-fe/*` (or vice versa).
5. **Stage 5 — Legacy Cleanup:** Archive or remove `pavilion-builder.ts` and `/app/architecture-lab` once regression tests confirm zero dependencies.
