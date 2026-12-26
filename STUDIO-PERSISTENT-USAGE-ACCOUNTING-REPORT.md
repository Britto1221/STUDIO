# Studio Persistent Usage Accounting Report

**Status:** **Verified offline (Real PGlite Postgres + RLS + unit tests) / Blocked by external infrastructure (remote Supabase migration push)**

## Architecture Implemented
1. **Database Schema & RLS ([20261225000036_persistent_ai_usage_accounting.sql](file:///c:/prompt-enhancer/supabase/migrations/20261225000036_persistent_ai_usage_accounting.sql)):**
   - Table `public.ai_usage_records` with `request_id text primary key`, `user_id`, `conversation_id`, `model`, `provider`, `status`, `input_tokens`, `output_tokens`, `real_cost_usd`, `openrouter_fee_usd`, `gst_usd`, `total_user_cost_usd`, `cost_status`, `pricing_version`, `openrouter_fee_rate`, `gst_rate`, `actual_transaction_fee_usd`, `created_at`, `completed_at`.
   - RLS enabled: `SELECT` restricted to `user_id = (select auth.uid())`; direct `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` revoked from `authenticated`/`anon`.
   - `SECURITY DEFINER` RPC `public.upsert_ai_usage_record(...)` returns `jsonb` (`to_jsonb(...)`), enforces caller ownership (`auth.uid() = p_user_id`), locks the row (`FOR UPDATE`), prevents double-charging already `completed` + `confirmed` requests, and reconciles `pending`/`failed`/`cancelled` records.
2. **Real PGlite Postgres + RLS Verification ([phase2-persistent-usage-postgres.test.ts](file:///c:/prompt-enhancer/tests/unit/3d-engine/phase2-persistent-usage-postgres.test.ts)):**
   - `1/1` passed (`EXIT_PG_USAGE=0`, `417ms`): verified `request_id` uniqueness, two-instance non-duplication, `pending -> cancelled` reconciliation, `failed` unpriced marking, simulated server restart survival, and User B RLS denial (`42501` / zero rows).
3. **Unit Verification ([usage-accounting.test.ts](file:///c:/prompt-enhancer/tests/unit/3d-engine/usage-accounting.test.ts)):**
   - `4/4` passed covering `real_cost * 1.16 * 1.18`, `"unavailable"` missing cost, `allocateCreditPurchaseFee()`, and RPC persistence.
