# STUDIO — PHASE 2H RAILWAY STAGING REPORT

## 1. Status: **BLOCKED**
- **Preflight Check:** `railway status` exited with `1` (`Unauthorized. Please login with railway login`), `RAILWAY_TOKEN=False`, `RAILWAY_PROJECT_ID=False`, `RAILWAY_ENVIRONMENT=False`.
- **Setup Required:** Run `railway login` (or set `RAILWAY_TOKEN`), link the existing staging service (`railway link`), verify staging env vars (`OPENROUTER_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), deploy to staging only (`railway up` targeting staging), and run Section 4 of `tests/e2e/phase2d3-live-staging.spec.ts`.
