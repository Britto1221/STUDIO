# Studio Supabase Migration Closure

**Timestamp:** 2026-12-26T07:11+05:30  
**Status:** **BLOCKED (Remote credentials unavailable)**

## Audited Migrations
- `supabase/migrations/20261225000036_persistent_ai_usage_accounting.sql`
- `supabase/migrations/20261225000037_cross_instance_abort.sql`

## Local PGlite Verification (Not Remote Production)
- `npx vitest run tests/unit/3d-engine/phase2-persistent-usage-postgres.test.ts`: **PASS** (`EXIT_PG_USAGE=0`)
- `npx vitest run tests/unit/3d-engine/cross-instance-cancellation.test.ts`: **PASS** (`EXIT_CI_VIS=0`)

## Remote Prerequisites Missing
- `SUPABASE_ACCESS_TOKEN`: `False`
- `SUPABASE_SERVICE_ROLE_KEY`: `False`
- `DATABASE_URL`: `False`
- `supabase` CLI: not installed in PATH

## Owner Action Required
1. Install/authenticate `supabase` CLI (`supabase login`) and link the target project.
2. Run `supabase db push` to apply `20261225000036` and `20261225000037`.
3. Verify `ai_usage_records` and `ai_generation_aborts` RLS and `SECURITY DEFINER` RPCs with two separate authenticated users.
