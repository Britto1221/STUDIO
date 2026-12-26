# STUDIO — PHASE 2H SUPABASE MIGRATION & RLS REPORT

## 1. Status: **BLOCKED** (Remote Apply) / **PASS** (Local PGlite)
- **Remote State:** `NEXT_PUBLIC_SUPABASE_URL=True`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=True`, `SUPABASE_SERVICE_ROLE_KEY=False`, `SUPABASE_ACCESS_TOKEN=False`, `SUPABASE_DB_URL=False`, `SUPABASE_CLI=False`. Remote probe in Phase 2D.3 returned HTTP `404` (`PGRST205`) for `public.model_preferences`.
- **Setup Required:** Apply `supabase/migrations/20261210000035_model_preferences.sql` via `supabase db push` (after installing/authenticating Supabase CLI) or the Supabase Dashboard SQL Editor, then run Section 2 of `tests/e2e/phase2d3-live-staging.spec.ts` with `E2E_LIVE=1`.
- **Local PGlite RLS Verification:** Passing (`tests/unit/3d-engine/phase2d2-durable-preferences.test.ts`).
