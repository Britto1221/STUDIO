# Studio — Release and Rollback Plan

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`  
Target Production: `https://studio-zeta-seven-39.vercel.app`

> [!IMPORTANT]
> **Separate authorizations are required** for: (1) Supabase migrations, (2) Bounded `$2.70` live Hydrogen benchmark, and (3) Selective Git commit/push & Vercel deployment.

---

## 1. Verified Environment Variable Inventory (No Secret Values Exposed)

| Variable | Req / Opt | Scope | Default | Purpose & Production Verification |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Required** | Client + Server | None | Supabase project URL (`src/lib/env.ts:7`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Required** | Client + Server | None | Supabase publishable/anon key, min 20 chars (`src/lib/env.ts:8`) |
| `NEXT_PUBLIC_APP_URL` | Optional | Client + Server | Origin fallback | Public URL for password-reset links (`src/lib/env.ts:9`, `.env.example:6`) |
| `STUDIO_DESIGN_RECORD_HMAC_KEY` | **Required (Agent)** | **Server-only** | None (**fails closed**) | ≥32-char HMAC-SHA256 secret for `DesignRecord` integrity (`src/lib/agent/design-record-store.ts:14`). **Missing in local `.env.local`; verify in Vercel.** |
| `GEMINI_API_KEY` | **Required (AI)** | **Server-only** | None (disables AI) | Google Gemini API key (`src/lib/env.ts:34`) |
| `GEMINI_MODEL` | Optional | **Server-only** | `gemini-4-hydrogen` | Primary production model (`src/lib/env.ts:66`); `/luna/i` rejected |
| `STUDIO_VISION_PROVIDER` | Optional | **Server-only** | `"openai"` | Drawing analysis provider (`openai` \| `gemini`, `analysis-provider.ts:14`) |
| `OPENAI_API_KEY` | **Required (OpenAI Vision)** | **Server-only** | None | OpenAI key when `STUDIO_VISION_PROVIDER=openai` (`analysis-provider.ts:21`) |
| `OPENAI_VISION_MODEL` | **Required (OpenAI Vision)** | **Server-only** | None | OpenAI vision model ID (`analysis-provider.ts:22`) |
| `OPENAI_VISION_INPUT_USD_PER_MILLION` | **Required (OpenAI Vision)** | **Server-only** | None | Positive numeric input price/1M (`analysis-provider.ts:23`) |
| `OPENAI_VISION_OUTPUT_USD_PER_MILLION` | **Required (OpenAI Vision)** | **Server-only** | None | Positive numeric output price/1M (`analysis-provider.ts:24`) |
| `AI_RECOGNITION` | Optional | **Server-only** | `"layout"` | `single` \| `multipass` \| `layout` (`src/lib/env.ts:38`) |
| `GEMINI_LAYOUT_MODEL` | Optional | **Server-only** | `GEMINI_MODEL` | Layout-pass model override (`src/lib/env.ts:96`) |
| `AI_TIMEOUT_MS` | Optional | **Server-only** | `45000` | Gemini request timeout ms (`src/lib/env.ts:37`) |
| `AI_LAYOUT_TIMEOUT_MS` | Optional | **Server-only** | `180000` (cap `220000`) | Layout pass timeout ms (`src/lib/env.ts:39,102`) |
| `NODE_ENV`, `VITEST`, `VITEST_WORKER_ID`, `STUDIO_SYNTHETIC_E2E` | Test/Runtime | Runtime | — | **Never set `VITEST*` or `STUDIO_SYNTHETIC_E2E=1` in production.** |

---

## 2. Database Migration Dependency & Rollback Matrix

Remote Supabase migration history is **UNVERIFIED** (`supabase` CLI absent). Apply in strict ascending order **after taking a Supabase backup**:

| Order | Migration | Objects Modified / Added | Dependencies | Rollback Classification |
| --- | --- | --- | --- | --- |
| 1 | `20261208000031_rpc_idempotency.sql` | Alters `public.ai_requests` (`attempt_id`, `completed_token_hash`); **drops & recreates** `finish_vision_request`, `reserve_vision_request`, `reserve_chat_request`, `save_chat_artifact_reply`; updates `guard_ai_request()` | `ai_requests`, `profiles`, `vision_sessions`, `conversations`, `artifacts`, `chat_messages` | **Destructive / Conditionally safe** — new RPC signatures replace old ones; rollback requires restoring prior function DDL |
| 2 | `20261209000032_design_records.sql` | Creates `design_records`, `design_record_versions`, RLS `SELECT` policies, `save_design_record()` (`SECURITY DEFINER`, `search_path=''`) | `auth.users(id)`, `public.projects(id, user_id)` | **Destructive if used** — dropping tables deletes saved `DesignRecord` history |
| 3 | `20261209000033_agent_budget_ledger.sql` | Creates `agent_budget_sessions`, `agent_budget_ledger`, RLS `SELECT`, `authorize_agent_budget_session`, `reserve_agent_budget`, `settle_agent_budget` (`numeric(12,6)`, `$3.00` cap) | `20261209000032` (`design_records(record_id, user_id)`) | **Destructive if used** — dropping tables deletes budget audit ledger |
| 4 | `20261209000034_agent_budget_authorize_lock.sql` | `CREATE OR REPLACE FUNCTION authorize_agent_budget_session` (adds per-user advisory lock for 3-session / `$9.00` cap) | `20261209000033` | **Safe** — re-applying `000033`'s function body cleanly reverts |

---

## 3. Release Sequence & Post-Deploy Verification

1. **Supabase preflight & backup:** Logical `pg_dump` / PITR snapshot → `supabase migration list` → apply `000031`–`000034` to staging → verify RLS & `authenticated`-only `EXECUTE` grants → apply to production.
2. **Bounded `$2.70` Hydrogen benchmark (staging):** Run 5-fixture benchmark under atomic DB budget cap before enabling live agent runs in production.
3. **Selective Git staging & Vercel deploy:** Stage **only** the `207` `INCLUDE` paths from [STUDIO-RELEASE-FILE-MANIFEST.md](file:///c:/prompt-enhancer/STUDIO-RELEASE-FILE-MANIFEST.md) (never `git add .`). Verify all env vars in Section 1 on Vercel, deploy, and smoke-check `/`, `/login`, `/about`, `/privacy`, `/terms`, `/manifest.webmanifest`, `/api/health` (`Cache-Control: no-store`), `CSP`, `nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`, and absence of `X-Powered-By`.
4. **Vercel rollback:** Instant Rollback in Vercel Dashboard to the prior deployment ID if any smoke check or CSP check fails.
