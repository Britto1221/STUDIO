# STUDIO — LIBRECHAT PHASE 2D.3 SUPABASE VERIFICATION

## 1. Live Supabase Probe
- **Environment:** `NEXT_PUBLIC_SUPABASE_URL=True`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=True`, `SUPABASE_SERVICE_ROLE_KEY=False`, `SUPABASE_CLI=False`.
- **Probe Result (`GET /rest/v1/model_preferences?select=id&limit=1`):**
  - HTTP `404` (`PGRST205`): `"Could not find the table 'public.model_preferences' in the schema cache"`.
- **Finding:** `supabase/migrations/20261210000035_model_preferences.sql` is **implemented** in the repository and **integration tested** against PGlite (`tests/unit/3d-engine/phase2d2-durable-preferences.test.ts` + Playwright), but **not yet applied** to the remote Supabase project.
- **Required Action Before Phase 2E:** Apply `supabase/migrations/20261210000035_model_preferences.sql` to the target Supabase project and run Section 2 of `tests/e2e/phase2d3-live-staging.spec.ts` with `E2E_LIVE=1`.
