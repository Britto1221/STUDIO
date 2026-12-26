# STUDIO — LIBRECHAT PHASE 2D.2 SECURITY REPORT

## 1. Security Controls Audited & Tested
- **PostgreSQL RLS (`supabase/migrations/20261210000035_model_preferences.sql`):** `select`, `insert`, `update`, and `delete` policies enforce `user_id = (select auth.uid())`. Tested against real PGlite RLS in `phase2d2-durable-preferences.test.ts`.
- **Cookie & Client Trust Elimination:** Removed `studio_lc_model_prefs` client cookie; model preferences are stored server-side in PostgreSQL and validated against `OPENROUTER_MODEL_REGISTRY` on both read and write.
- **Invalid Model & Effort Rejection:** Unknown models and unsupported reasoning efforts (e.g., `Haiku 5.6` with `high`) return HTTP `400` (`phase2d2-deployment-readiness.spec.ts` & `phase2d2-durable-preferences.test.ts`).
- **Authentication & Ownership:** All `/api/*` and `/c/*` endpoints require Supabase `currentUser()` (`401` / `/login?next=...` redirect) and enforce `UUID_RE` (`400`) + `getConversation()` ownership (`404`).
- **Credentials:** `OPENROUTER_API_KEY` and `STUDIO_LIBRECHAT_BRIDGE_TOKEN` remain strictly server-side.
