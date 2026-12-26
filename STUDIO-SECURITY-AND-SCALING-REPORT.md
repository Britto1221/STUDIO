# Studio Security and Scaling Report

**Status:** **Verified offline (`librechat-endpoint-security.test.ts`: `4/4`, `phase2d2-durable-preferences.test.ts`: `1/1`, `usage-accounting.test.ts`: `4/4`)**

## Findings
1. **Authentication & Trusted Identity:**
   - `/api/librechat/v1/chat/completions` verifies `STUDIO_LIBRECHAT_BRIDGE_TOKEN` with `timingSafeEqual` and validates HMAC-signed `x-studio-user-assertion` (`librechat-endpoint-security.test.ts`: `4/4` passed).
   - Client-supplied `system` messages are stripped so `CHAT_AGENT_SYSTEM` cannot be overridden.
2. **RLS & Usage Record Access Control:**
   - `public.ai_usage_records` (`20261225000036_persistent_ai_usage_accounting.sql`) restricts `SELECT` to `user_id = (select auth.uid())`, revokes direct `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` from `authenticated`/`anon`, and enforces `auth.uid() = p_user_id` inside `SECURITY DEFINER` `upsert_ai_usage_record()`.
3. **Multi-Instance Scaling Gaps Identified:**
   - **Resolved in Phase 2:** AI usage accounting (`usage-accounting.ts`) now persists/queries via Supabase `ai_usage_records` instead of relying on process-local `Map` in production.
   - **Remaining Process-Local State:** `activeGenerations` in [active-generations.ts](file:///c:/prompt-enhancer/src/features/librechat-integration/active-generations.ts) uses a process-local `Map` for `AbortController` registration. In multi-instance deployments without sticky sessions, `/api/ask/[endpoint]/abort` will only cancel generations running on the same server instance.
4. **Secret Handling:**
   - `OPENROUTER_API_KEY` and `STUDIO_LIBRECHAT_BRIDGE_TOKEN` are read server-side only; zero secrets are logged or exposed to client bundles.
