# STUDIO — BUDGET ENFORCEMENT REPORT (PHASE 4A)

Date: 2026-12-22
No paid provider call was made in this phase. Actual live expenditure is $0.00 and no live benchmark report exists.

## 1. Limits and envelope

- Maximum per complete architectural design session: **$3.00 USD** (`agent_budget_sessions.max_budget_usd > 0 and <= 3.0`).
- Maximum independently authorised live sessions per user: **3** (`authorize_agent_budget_session` enforces `authorized_count < 3`, returning `session_limit`).
- Intended maximum spend: 3 × $3.00 = **$9.00**.
- Allowance reserve: **$2.00** inside the **$11.00** allowance (`$9.00 + $2.00`).
- The database is the authoritative enforcement layer; local `budget.ts` is used for estimates and pre-flight checks only.

## 2. Schema and invariants

Migration `supabase/migrations/20261209000033_agent_budget_ledger.sql`:

- `agent_budget_sessions(record_id PK, user_id, max_budget_usd, live_authorized, timestamps)`, FK to `design_records(record_id, user_id)`, RLS SELECT-only for owner.
- `agent_budget_ledger(reservation_id PK, user_id, record_id, stage, provider, model, idempotency_key, status, billable, reserved_usd, spent_usd, token/image/retry/elapsed/tool counters, error_code, timestamps)`.
- Constraints:
  - `spent_usd <= reserved_usd` — a settlement can never exceed its reservation, so total spend can never exceed the sum of authorised reservations and therefore never exceed $3.00.
  - `status <> 'released' or spent_usd = 0`.
  - `provider <> 'mock' or billable = false`.
  - `reserved_usd >= 0 and reserved_usd <= 3.0`.
  - `unique (user_id, idempotency_key)`.
- RLS SELECT-only for owner; INSERT/UPDATE/DELETE/TRUNCATE revoked from `authenticated`/`anon`.
- All mutations via `security definer set search_path = ''` RPCs, executable only by `authenticated`.

## 3. Reservation flow

`reserve_agent_budget(...)`:

1. Validates authenticated user, identifiers, stage, provider, model, token counts, retry count and amounts.
2. Rejects mock calls that request paid reservation (`invalid_budget`); rejects paid provider calls without positive reservation or with `billable !== true`; rejects paid calls on a session without `live_authorized` (`live_not_authorized`).
3. Serialises all budget operations for a user/record with `pg_advisory_xact_lock('studio-k:agent-budget:<uid>:<record>')`; shares-locks the DesignRecord row.
4. Ensures a session row exists (default `live_authorized = false`, so an unknown record cannot reserve paid spend).
5. Idempotency: if the same reservation ID or idempotency key already exists with identical parameters, returns `duplicate: true` without holding more budget; different parameters return `idempotency_conflict`.
6. Computes `remaining = max_budget - sum(spent) - sum(reserved where status = 'reserved')`. If the new reservation exceeds remaining, returns `budget_exhausted` with remaining/required/spent/held amounts and inserts nothing.
7. Inserts a `reserved` row and returns updated totals.

The coordinator (`callModel`) performs local `reserveBudget` first, then calls the database hook `reserve` **before** dispatching the provider request. If the database rejects the reservation, the adapter is never called and the run stops with `budget_exhausted`, `live_not_authorized` or another mapped stop reason.

## 4. Settlement, failure and release

`settle_agent_budget(...)`:

- Outcomes: `completed` → status `settled`; `failed` → status `failed`; `released` → status `released`.
- Rejects spend greater than the reserved amount and rejects release with non-zero spend (`invalid_budget`).
- Replaying the same settlement (same status and spend) returns `duplicate: true`; a different settlement returns `already_settled`.
- Owned by `auth.uid()`; another user gets `not_found`.
- Updates usage counters: tokens in/out, reasoning tokens, image count, retries, elapsed ms, tool calls, accepted/rejected operations, error code.

Coordinator accounting (`src/lib/agent/coordinator.ts`, `src/lib/agent/budget.ts`):

- On success, actual reported token usage is priced with the stage's verified pricing override (Gemini Hydrogen pricing or OpenAI env pricing). For OpenAI, output + reasoning tokens use the configured output price through `estimateVisionCost`.
- If usage is missing or billable call fails, the conservative reserved worst-case amount is retained, so failed calls cannot bypass the budget.
- `settleBudget` clamps the local settled cost to `reservation.estimatedMaxCostUsd` before the DB settlement call, guaranteeing `spent_usd <= reserved_usd`.
- If the database settlement is not confirmed, the run stops with `budget_ledger_error`; the reserved amount remains held/charged conservatively and no further calls are made.
- `release` is available for reservations never dispatched (used in ledger tests); coordinator calls settle with `failed` or `completed` after dispatch.
- Reservations include image count and retry allowance fields; the current coordinator reserves with `maxRetries: 0` and passes actual retries from the adapter output (existing provider modules may perform their own bounded retry; retries are recorded).

## 5. Unknown pricing and no provider switching

- `src/lib/agent/provider-plan.ts` resolves a stage target before local/DB reservation:
  - Gemini reasoning requires `gemini-4-hydrogen` in production; other models are `model_not_allowed`; Luna is allowed only with `testHarness: true` and still requires known pricing.
  - Gemini pricing comes from `pricingForModel`; unknown models fail with `pricing_unknown`.
  - Understand with drawing images uses OpenAI drawing interpretation when configured and priced (`visionAnalysisConfig` pricing); missing price fails `pricing_unknown`; missing configuration/key fails `provider_unavailable`; it never falls back to Gemini automatically.
  - Design/Critique with images still use Gemini reasoning; OpenAI is not selected for those stages.
- No fallback provider or automatic model switch exists in the adapter; errors propagate as safe stop reasons.
- The budget reservation is keyed by the resolved provider/model; `expectedProvider` mismatch handling from the local budget layer remains available.

## 6. Local budget compatibility

- `src/lib/agent/budget.ts` retains `DEFAULT_SESSION_BUDGET_USD = 3.0`, `THREE_SESSION_ENVELOPE_USD = 9.0`, `OVERALL_ALLOWANCE_USD = 11.0`, local reserve/settle/release and cost reporting.
- `BudgetReservation` now includes optional `maxRetries`; `settleBudget` clamps spend to the reservation ceiling.
- Existing budget tests (5) and coordinator tests (6) still pass unchanged.

## 7. Test evidence

`tests/unit/db/agent-persistence.test.ts` (PGlite, real migrations):

1. Unauthorised paid reservation is refused (`live_not_authorized`).
2. Authorisation is idempotent; fourth session for a user returns `session_limit`; budget > $3.00 returns `invalid_budget`; authorisation is per user and cross-user record returns `not_found`.
3. Reservation holds budget ($1.50 + $1.50 = $3.00); replay by reservation ID or idempotency key does not double-hold; conflicting reuse returns `idempotency_conflict`; a $1.60 reservation against $1.50 remaining fails `budget_exhausted`; $0.01 against $0 remaining fails; another authorised session has its own $3.00.
4. Settlement below reservation updates spent/held/remaining; replay is idempotent; different amount returns `already_settled`; spend above reservation fails `invalid_budget`; failed call retains charged amount; release with spend fails; release with zero spend frees budget; mock provider cannot hold paid budget and settles at $0.
5. Cross-user settlement returns `not_found`; RLS hides ledger/session rows; direct DML is blocked.

`tests/unit/agent/phase4-store.test.ts` verifies the server client rejects invalid budgets locally and maps reservation/settlement fields (including mock `billable: false`) to RPCs.

`tests/unit/agent/phase4-adapter-coordinator.test.ts` verifies the adapter is not called when the DB hook rejects a reservation, and that an unconfirmed settlement stops with `budget_ledger_error`.

`tests/unit/agent/phase4-policy.test.ts` verifies fail-closed provider/pricing resolution.

Focused run result: 8 files, 49 tests passed.

## 8. Actual expenditure

- Provider requests in this phase: **0**.
- Paid tokens/images/reasoning charged: **$0.00**.
- Database reservations/settlements in production: none.
- Estimated/measured live benchmark cost: not applicable; no live evaluation was authorised or run.

## 9. Limitations

- Concurrency was tested on PGlite's single connection; the advisory lock and constraints are designed for concurrent PostgreSQL transactions, but no multi-connection Postgres concurrency stress test was run.
- Pricing values are configuration/code values (`$1.50/$7.50` per 1M tokens for Hydrogen in `src/lib/gemini/pricing.ts`; OpenAI from env). They were not re-verified with live provider billing in this run.
- Provider-reported token usage is trusted for settlement; when missing, the conservative reservation is retained. If a provider bills above its reported usage or prices change without config update, actual invoice and ledger could differ.
- The evaluation session budget of $3.00 is enforced per `record_id` (`vision-<sessionId>`); creating many Vision sessions could authorise up to three live sessions per user (by design) but does not automatically authorise further sessions beyond the three-session limit.
