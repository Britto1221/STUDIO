# Studio Security and Scaling Validation

**Status:** **Verified offline (`librechat-endpoint-security.test.ts`: `4/4`, `phase2-persistent-usage-postgres.test.ts`: `1/1`, `phase2d2-durable-preferences.test.ts`: `1/1`)**

## Verified Controls
- **Authentication & Bridge Security:** HMAC-signed `x-studio-user-assertion` + `timingSafeEqual` bridge token; client `system` messages stripped.
- **RLS & Ownership:** `ai_usage_records` and `ai_generation_aborts` enforce owner-scoped `SELECT` RLS and `SECURITY DEFINER` RPCs (`auth.uid() = p_user_id`), revoking direct `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` from `authenticated`/`anon`.
- **Cross-Instance Cancellation:** Added `public.ai_generation_aborts` (`20261225000037_cross_instance_abort.sql`) + `recordCrossInstanceAbort()` / `hasRemoteAbortSignal()` in `active-generations.ts` alongside the fast in-memory `AbortController` map.
- **Secret Handling & Health:** `OPENROUTER_API_KEY` and `STUDIO_LIBRECHAT_BRIDGE_TOKEN` remain server-side only; `GET /api/health` exposes configuration booleans only (`{ ok, service, configured: { supabase, ai } }`).
