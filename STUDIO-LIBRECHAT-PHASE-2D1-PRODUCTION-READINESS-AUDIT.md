# STUDIO — LIBRECHAT PHASE 2D.1 PRODUCTION READINESS AUDIT

## 1. Executive Decision: **CONDITIONAL GO** for Phase 2E
- **Offline / End-to-End Integration:** All critical requirements pass against Studio's production Next.js build and isolated PostgreSQL (PGlite) Supabase environment.
- **Condition before Live Production Cutover:** `OPENROUTER_API_KEY` is currently absent (`OPENROUTER_ENV_PRESENT=False`), so live OpenRouter inference and live model ID resolution remain **BLOCKED** until credentials are provisioned.

## 2. Independent Audit Findings & Hardening Applied
1. **Schema Bug Discovered & Fixed (`conversations.model_id`):**
   - *Independently inspected:* `supabase/migrations/20261205000027_chat_conversations_artifacts.sql` defines `conversations.model_id` as `uuid` (used for the active 3D artifact ID, not AI model strings).
   - *Hardening implemented:* Created `src/features/librechat-integration/model-preferences.ts` (user-scoped in-memory + HTTP-only `studio_lc_model_prefs` cookie) and updated `/api/ask/[endpoint]`, `/api/convos`, `/api/convos/[conversationId]`, and `/api/convos/update` so model switching (`Opus 5.6`, `Luna 6`, etc.) persists per conversation across reloads without corrupting `conversations.model_id`.
2. **Upstream Edit Endpoint Added (`/api/edit/[endpoint]`):**
   - *Independently inspected:* `vendor/librechat/packages/data-provider/src/createPayload.ts` routes edited submissions to `/api/edit/[endpoint]`.
   - *Hardening implemented:* Added `src/app/api/edit/[endpoint]/route.ts` backed by the same canonical handler.
3. **Strict Model Validation:**
   - `/api/ask/[endpoint]` and `/api/convos/update` validate models via `resolveOpenRouterModel()` and reject invalid/unsupported model names with HTTP `400` rather than silently substituting.
4. **Attachment & File Upload Workflow:**
   - **Deferred:** `/api/files` and `/api/files/images` upload routes are not exposed as placeholders; existing `chat_messages.attachments` metadata is preserved in `GET /api/messages/[conversationId]`.
5. **Production `/app` & `LibreChatStudioShell`:**
   - Preserved untouched (`librechat-fe-studio.spec.ts` passes on desktop and mobile).
