# STUDIO — LIBRECHAT PHASE 2D.2 PREFERENCE PERSISTENCE REPORT

## 1. Audit of Previous Storage
- **Inspected:** Previous `src/features/librechat-integration/model-preferences.ts` used an in-memory `Map` + `studio_lc_model_prefs` cookie. That design was not durable across container restarts/redeploys, not shared across horizontally scaled instances, and capped to 20 browser-local entries.

## 2. Durable PostgreSQL Implementation
- **Implemented (`supabase/migrations/20261210000035_model_preferences.sql`):**
  - Table `public.model_preferences` with `id`, `user_id`, `scope` (`'global' | 'workspace' | 'conversation'`), `project_id`, `conversation_id`, `model_name`, `reasoning_effort`, `updated_at`.
  - Partial unique indexes for `global`, `workspace`, and `conversation` scopes.
  - RLS enabled with `select`, `insert`, `update`, and `delete` policies enforcing `user_id = (select auth.uid())`.
- **Implemented (`src/features/librechat-integration/model-preferences.ts` & `src/app/api/librechat-fe/preferences/route.ts`):**
  - Removed in-memory `Map` and `studio_lc_model_prefs` cookie completely.
  - Resolves priority `Conversation override > Workspace (project) preference > Global preference > System default ("Sonnet 5.6")`.
  - Validates `model_name` and `reasoning_effort` against `OPENROUTER_MODEL_REGISTRY` server-side.
  - `conversations.model_id` (artifact UUID FK) is never written with AI model names.
- **Unit / Integration / Browser Tested:** Verified in `tests/unit/3d-engine/phase2d2-durable-preferences.test.ts` and `tests/e2e/phase2d2-deployment-readiness.spec.ts` (confirmed `studio_lc_model_prefs` cookie is absent and preferences persist across reloads).
