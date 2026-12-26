# STUDIO — LIBRECHAT PHASE 2D.4 SUPABASE REPORT

## 1. Status: **BLOCKED** (Remote Migration Not Applied)
- **Credentials Checked:** `NEXT_PUBLIC_SUPABASE_URL=True`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=True`, `SUPABASE_SERVICE_ROLE_KEY=False`, `SUPABASE_ACCESS_TOKEN=False`, `SUPABASE_DB_URL=False`, `DATABASE_URL=False`, `SUPABASE_CLI=False`.
- **Observed Remote State (Phase 2D.3 probe):** `GET /rest/v1/model_preferences?select=id&limit=1` returned HTTP `404` (`PGRST205`: `"Could not find the table 'public.model_preferences' in the schema cache"`).
- **Action Taken:** Remote mutation stopped per Phase 2D.4 rules.
- **Required Operator Action:** Apply `supabase/migrations/20261210000035_model_preferences.sql` to the target Supabase project via the approved Supabase migration workflow (`supabase db push` or Supabase Dashboard SQL Editor), then verify REST + RLS with real authenticated test accounts (`E2E_LIVE=1`).
- **Local PGlite Verification:** Passing (`tests/unit/3d-engine/phase2d2-durable-preferences.test.ts` + Playwright synthetic suites).
