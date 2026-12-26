# Studio — Security & Database Verification Report

Date: 2026-12-23  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

## 1. Existing Database Migrations Discovered & Verified

The repository already contains **17 ordered SQL migrations** under `supabase/migrations/`, including the three Phase 4A/4.1 architectural agent migrations:

| Migration | Purpose | Security Controls |
| --- | --- | --- |
| `20261209000032_design_records.sql` | `public.design_records`, `public.design_record_versions`, `public.save_design_record()` | Owner-scoped RLS (`SELECT` only); `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` revoked from `authenticated`/`anon`; `SECURITY DEFINER`, `set search_path = ''`, `EXECUTE` restricted to `authenticated`; project ownership FK `(project_id, user_id)`; advisory lock `studio-k:design-record:<id>`; optimistic versioning; monotonic `sceneRevision`; SHA-256 digest + 64-hex HMAC validation; 2 MB JSON size cap. |
| `20261209000033_agent_budget_ledger.sql` | `public.agent_budget_sessions`, `public.agent_budget_ledger`, `authorize_agent_budget_session()`, `reserve_agent_budget()`, `settle_agent_budget()` | Exact `numeric(12,6)` monetary representation (no JS float source of truth); hard `$3.00` session cap (`max_budget_usd <= 3.0`); `spent_usd <= reserved_usd` CHECK; `provider <> 'mock' or billable = false`; unique `(user_id, idempotency_key)`; `pg_advisory_xact_lock` per record; `SECURITY DEFINER`, `set search_path = ''`; `EXECUTE` revoked from `public`/`anon`. |
| `20261209000034_agent_budget_authorize_lock.sql` | Hardened `public.authorize_agent_budget_session()` | Adds per-user advisory lock (`studio-k:agent-budget-user:<uid>`) closing the concurrent race across different records that could previously bypass the 3-session (`$9.00`) envelope. |

## 2. Database & RLS Test Results (Real In-Process PostgreSQL via PGlite)

Command: `npx vitest run tests/unit/db/agent-persistence.test.ts tests/unit/db/rls.test.ts tests/unit/db/account-export.test.ts tests/unit/db/chat-artifacts.test.ts tests/unit/db/model-revisions.test.ts`  
Result: **`35 / 35` passed across 5 test files (`9.59s`)**

- `tests/unit/db/agent-persistence.test.ts` — **7 / 7 passed** (versioned DesignRecord, immutable history, cross-user isolation, atomic `$3.00` budget ledger, idempotency, settlement invariants, concurrency locks).
- `tests/unit/db/rls.test.ts` — **12 / 12 passed**.
- `tests/unit/db/chat-artifacts.test.ts` — **8 / 8 passed**.
- `tests/unit/db/model-revisions.test.ts` — **7 / 7 passed**.
- `tests/unit/db/account-export.test.ts` — **1 / 1 passed**.

## 3. Application-Layer Security Verification

| Control | Status | Evidence |
| --- | --- | --- |
| `gemini-4-hydrogen` production model lock | **Implemented and verified** | `src/lib/env.ts:66` (`PRIMARY_GEMINI_MODEL`), line 68 (`isGeminiModelId` rejects `/luna/i`). |
| `gpt-6-luna` test-only enforcement | **Implemented and verified** | `src/app/api/chat/route.ts:293` (requires `NODE_ENV === "test"` AND `VITEST`/`VITEST_WORKER_ID`). |
| `allowConfirmedOverride` server-only | **Implemented and verified** | Present only in `src/lib/vision/tools.ts` (lines 79, 1333) and `src/lib/agent/tool-orchestrator.ts` (lines 142, 149, 269, 275, 278, 284). Zero HTTP/client/model-facing surface. |
| Coordinator API route protections | **Implemented and verified** | `src/app/api/agent/coordinator/route.ts`: strict same-origin check (`isAllowedSameOriginStrict`), `application/json` content-type check, auth (`currentUser()`), 64 KB body cap, Zod `AgentActionSchema`, `Cache-Control: no-store`. |
| Dependency vulnerabilities | **Verified clean** | `npm audit --json` → `{"info":0,"low":0,"moderate":0,"high":0,"critical":0,"total":0}`. |
| `debug.log` secret scan | **Verified clean** | `secret_matches=0`; removed locally. |

## 4. Production Gap & Recommendations

1. **Migrations `000032`–`000034` not applied to production:** Verified only against PGlite locally; apply via standard Supabase migration pipeline after explicit approval.
2. **HTTP security headers (`next.config.ts` vs. live production `studio-zeta-seven-39.vercel.app`):** Local `next.config.ts` **already configures** `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `Strict-Transport-Security: max-age=63072000; includeSubDomains`. Live production currently serves an older deployment where only `Strict-Transport-Security` was observed on `/`, `/login`, and `/api/health`. Deploying the current `next.config.ts` resolves this gap.
3. **Note on `20261207000030_ai_usage_metering.sql`:** General product usage metering intentionally imposes no period quota; the `$3.00` USD cap applies specifically to `agent_budget_sessions` / `agent_budget_ledger` for coordinator sessions.
4. **Honesty note:** Automated PGlite tests do not prove full production security under real Supabase network/pooler load, live JWT issuance, or adversarial prompt injections from real drawings.
