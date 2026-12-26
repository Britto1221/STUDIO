# Studio — Backend and Database Audit

## Authentication, Database & Migrations
- **Auth:** Supabase Auth (`@supabase/ssr`, `src/proxy.ts`, `currentUser()`, `requireUser()`). Single authoritative auth system.
- **Migrations (`supabase/migrations/`):** **18 SQL files** (`20261203000001_init.sql` through `20261210000035_model_preferences.sql`), covering `profiles`, `projects`, `project_tasks`, `project_milestones`, `project_notes`, `project_files`, `project_specifications`, `project_feedback`, `conversations`, `messages`, `artifacts`, `design_records`, `agent_budget_ledger`, `model_preferences`, and RPCs (`reserve_chat_request`, `finish_vision_request`, `refresh_storage_usage`).
- **RLS & Ownership:** Every table uses RLS; API routes additionally enforce `currentUser()` and UUID validation (`UUID_RE`).

## Duplicated APIs & In-Memory State Identified
1. **Duplicated LibreChat API Routes:**
   - Root-level routes (`/api/ask/[endpoint]`, `/api/ask/[endpoint]/abort`, `/api/convos/*`, `/api/messages/[conversationId]`, `/api/config`, `/api/endpoints`, `/api/models`, `/api/user`, `/api/edit/[endpoint]`) AND `/api/librechat-fe/*` routes both exist (many `/api/librechat-fe/*` routes re-export or wrap the same handlers).
2. **In-Memory Active Generation Registry (`src/features/librechat-integration/active-generations.ts`):**
   - Stores active `AbortController` instances in a Node process `Map`. Works in single-instance deployments; multi-instance horizontal scaling would require Redis/DB pub-sub for cross-instance abort.
3. **Remote Supabase Verification Status:**
   - Local `.env.local` lacks `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ACCESS_TOKEN`, so remote migration/RLS execution remains externally blocked.
