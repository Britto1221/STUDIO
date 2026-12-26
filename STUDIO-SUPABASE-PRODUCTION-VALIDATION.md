# Studio Supabase Production Validation

- **Local Real Postgres + RLS (`tests/unit/3d-engine/phase2-persistent-usage-postgres.test.ts`):** **Verified (`EXIT_PG_USAGE=0`, `417ms`)** using PGlite with all migrations including `20261225000036_persistent_ai_usage_accounting.sql`. Verified `request_id` uniqueness, two-instance non-duplication, `pending -> cancelled` reconciliation, `failed` unpriced marking, restart survival, and cross-user RLS denial (`42501` / zero rows).
- **Model Preferences RLS (`tests/unit/3d-engine/phase2d2-durable-preferences.test.ts`):** **Verified (`1/1` passed)**.
- **Cross-Instance Abort Migration (`supabase/migrations/20261225000037_cross_instance_abort.sql`):** Authored with owner-scoped RLS and `request_generation_abort()` `SECURITY DEFINER` RPC.
- **Remote Supabase Push:** **Blocked by external infrastructure** — `.env.local` contains `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` only (no `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_ACCESS_TOKEN` for remote DDL/migration push).
