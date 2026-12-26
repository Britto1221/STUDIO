# STUDIO — LIBRECHAT ARCHITECTURE AUDIT

## 1. Upstream LibreChat Assessment
- **Repository:** `https://github.com/danny-avila/LibreChat`
- **License:** MIT License (permits commercial & custom integration with copyright/license notice preservation).
- **Architecture:** React/Vite frontend + Node/Express API + MongoDB (conversations/users/presets) + Meilisearch (search) + custom OpenAI-compatible endpoints (`librechat.yaml`).
- **BYOK & Providers:** Native encrypted user-level API key storage (`CREDS_KEY` / `CREDS_IV`) and Anthropic Claude support.

## 2. Existing Studio Backend
- **Framework:** Next.js 16 + Supabase (PostgreSQL + RLS) + `src/app/api/chat/route.ts` + `src/features/chat/store.ts` + `src/features/chat/revisions.ts` + `src/lib/3d-engine/*` + `src/app/app/artifacts/[id]/page.tsx`.
- **Integration Boundary:** Keep Studio's coordinator, `DesignRecord`, `SceneManifest`, `UnifiedWebGLRenderer`, and Supabase `artifacts` independent; connect LibreChat via a custom endpoint -> `src/features/librechat-integration/adapter.ts`.
