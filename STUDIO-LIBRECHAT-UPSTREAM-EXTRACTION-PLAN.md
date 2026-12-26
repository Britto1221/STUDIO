# STUDIO — LIBRECHAT UPSTREAM EXTRACTION PLAN (PHASE 1)

## 1. Upstream Source Investigation (`danny-avila/LibreChat`, pinned `v0.7.7`)
- **Monorepo Layout:** npm workspaces with `packages/data-provider` (`librechat-data-provider`) and `client/` (Vite + React + Recoil + TanStack Query + `react-router-dom` + Tailwind CSS).
- **Primary Frontend Modules (`client/src/`):**
  - `components/Chat/ChatView.tsx` — main chat layout & SSE lifecycle
  - `components/Chat/Messages/` — message rendering, markdown, edit/regenerate/retry, tool-call badges
  - `components/Chat/Input/ChatForm.tsx` — multiline composer, attachments, stop button
  - `components/Chat/Menus/Endpoints/` — native model selector & reasoning-effort controls
  - `components/Nav/` — conversation history sidebar, search, settings
  - `components/Chat/Landing.tsx` — welcome screen
- **Data Layer (`packages/data-provider`):**
  - Houses shared TypeScript types, Zod schemas, React Query keys/hooks, and `dataService` Axios/SSE transport targeting `/api/config`, `/api/models`, `/api/convos`, `/api/messages`, `/api/ask/*`, `/api/files`.
  - Requires building `packages/data-provider` (`npm run build:data-provider`) before compiling `client/`.

---

## 2. Extraction & Mounting Assessment
- **Direct Next.js App Router Import:** `client/` relies on `react-router-dom`, Vite env/aliases (`~/`), and Recoil global state, so individual components cannot be drop-in imported into Next.js Server Components without either a Vite build or router/alias shims.
- **Recommended Extraction Path (Zero Express / Zero MongoDB / Zero Docker):**
  1. Vendor/checkout `danny-avila/LibreChat` `v0.7.7` (`packages/data-provider` + `client/`).
  2. Build `packages/data-provider` and `client/` as a standalone static SPA (or mounted micro-frontend) served by Studio, configuring its API base to Studio's `/api/librechat-fe/*` compatibility endpoints.
  3. Implement the full `librechat-data-provider` endpoint surface in `/api/librechat-fe/*` (`/config`, `/models`, `/convos`, `/messages`, `/ask`, `/files`) backed exclusively by Studio's Supabase PostgreSQL (`conversations`, `messages`, `artifacts`, `projects`, `requireUser()`).
  4. Map Studio's 5 OpenRouter models (`Luna 6`, `Sol 6.2`, `Sonnet 5.6`, `Opus 5.6`, `Haiku 5.6`) and reasoning-effort options into `/api/librechat-fe/config` & `/models`.

---

## 3. Phase 1 Status
- **Application Code Modified:** None (Phase 1 investigation only, per instructions).
- **Working Baseline Preserved:** `LibreChatStudioShell` at `/app` remains intact until Phase 2+ upstream extraction passes acceptance tests.
