# Studio — Phase 2I: Supabase and Railway Report

## External Infrastructure Status

### Remote Supabase
- Local migration file present: `supabase/migrations/20261210000035_model_preferences.sql`.
- `.env.local` contains `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, but **no** `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN`, or `DATABASE_URL` for remote CLI migration/inspection.
- Remote migration status and remote RLS execution remain **EXTERNALLY BLOCKED** (credentials missing).

### Railway
- `railway whoami` returned `Unauthorized. Please login with railway login` (`EXIT_RAILWAY=1`).
- No `railway.json` or `railway.toml` is present in the repository.
- Remote Railway deployment validation remains **EXTERNALLY BLOCKED** (CLI not authenticated).
