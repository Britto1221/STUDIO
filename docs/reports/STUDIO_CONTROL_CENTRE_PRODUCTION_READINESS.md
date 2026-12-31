# Studio Personal Control Centre — Production Readiness & Durable Persistence Report

Date: 2026-12-31  
Scope: Durable Supabase persistence, optimistic concurrency protection, secret-redacted audit logging, auth readiness, and verification for `/admin`.  
Final Verdict: **CONDITIONAL GO**

> All locally implementable persistence, concurrency, redaction, and security hardening is complete and verified (`Vitest 4/4 files, 16/16 tests`, `ESLint 0 errors`, `tsc --noEmit 0 errors`).  
> Verdict remains **`CONDITIONAL GO`** strictly because remote/hosted items (applying migration `20261231000045` to hosted Supabase, provisioning `STUDIO_ADMIN_EMAIL` / `STUDIO_ADMIN_PASSWORD` in hosting env, and running hosted staging E2E) require explicit owner approval and hosted credentials — **none of which were fabricated or bypassed**.

---

## 1. Files Created & Modified

### New Migration
- `supabase/migrations/20261231000045_admin_control_centre.sql`
  - `public.admin_personality_versions` (unique `(owner_id, version)`, partial unique index guaranteeing at most ONE `is_active` row per owner, strict RLS `owner_id = auth.uid()` for SELECT/INSERT/UPDATE/DELETE).
  - `public.admin_audit_events` (append-only, strict RLS `owner_id = auth.uid()` for SELECT/INSERT only).
  - Prompt Inspector snapshots intentionally **not** persisted to database (remain ephemeral by default).

### Modified Source Files
- `src/lib/admin/personality-store.ts` — Added `PersonalityVersionConflictError`, `getPersonalityStateDurable()`, `savePersonalityVersionDurable()` (with optimistic concurrency `expectedVersion` check + `23505` conflict handling), and `rollbackPersonalityVersionDurable()`. Preserves local JSON/memory fallback for seamless local dev when the migration isn't applied yet.
- `src/lib/admin/audit-log.ts` — Added `redactAuditMetadata()`, `sanitizeAuditSummary()`, `persistAdminAudit()`, and `listDurableAdminAuditEntries()`. Redacts sensitive keys (`apiKey`, `password`, `secret`, `token`, `cookie`, `authorization`, `bearer`, `credential`) and secret-shaped values (`sk-or-v1-*`, `gsk_*`, `nvapi-*`, `AQ.*`, `AIza*`). Retains bounded in-memory buffers as a fast runtime cache.
- `src/app/api/admin/personality/route.ts` — Switched to durable helpers; returns HTTP `409` on `PersonalityVersionConflictError`.
- `src/app/api/admin/health/route.ts` — Switched to `listDurableAdminAuditEntries()`; surfaces `auditStorageBackend` (`"supabase"` vs `"memory"`).
- `src/app/api/admin/overview/route.ts` — Switched to `getPersonalityStateDurable()` and `listDurableAdminAuditEntries()`.
- `src/app/api/admin/memory/route.ts` — Persists memory updates, deletions, and runtime cache clears/restores via `persistAdminAudit()`.
- `src/app/api/admin/benchmarks/route.ts` — Persists local/gated benchmark events via `persistAdminAudit()`.
- `tests/unit/admin/control-centre.test.ts` — Added optimistic concurrency conflict test, audit metadata/summary redaction test, and durable Supabase roundtrip test.

---

## 2. Persistence Architecture

| Subsystem | Authoritative Store (When Migrated) | Local / Fallback Store | Serverless Multi-Instance Safe? |
|---|---|---|---|
| Admin Auth (`src/lib/admin/auth.ts`) | Stateless HMAC-SHA256 signed `HttpOnly` cookie verified against env vars | None (fails closed) | **Yes** |
| Personality Versions (`personality-store.ts`) | Supabase `public.admin_personality_versions` (RLS + unique active index) | `data/studio-personality-versions.json` / memory | **Yes** (once migration applied) |
| Audit Events (`audit-log.ts`) | Supabase `public.admin_audit_events` (append-only, RLS, redacted) | Bounded in-memory ring buffer (`120`) | **Yes** (once migration applied) |
| Prompt Inspector (`inspector-store.ts`) | Ephemeral in-memory ring buffer (`40`) by design | Ephemeral in-memory | Intentional per-instance diagnostic buffer |
| Health Error Counters (`audit-log.ts`) | Bounded in-memory ring buffer (`100`) | Bounded in-memory | Ephemeral per-instance |

---

## 3. Environment Configuration Checklist

Required for `/admin` in `.env.local` and hosting environment (never committed):

- [ ] `STUDIO_ADMIN_EMAIL` — Owner sign-in email (case-insensitive)
- [ ] `STUDIO_ADMIN_PASSWORD` — Strong unique password (exact match, constant-time verified)
- [ ] `STUDIO_ADMIN_SESSION_SECRET` — Optional dedicated HMAC signing secret (defaults to `STUDIO_ADMIN_PASSWORD`)
- [ ] `STUDIO_ENABLE_PROMPT_INSPECTOR` — Leave unset or `0` in production; set `1` only for explicit developer inspection
- [ ] `STUDIO_OWNER_EMAIL` / `STUDIO_OWNER_USER_ID` — Optional extra pinning for legacy owner checks

---

## 4. Verification Results

### Local Automated Checks
- **Vitest**: `4/4` files, `16/16` tests passed (`1.22s`):
  - `tests/unit/admin/control-centre.test.ts` (`6/6`)
  - `tests/unit/chat/studio-personality.test.ts` (`3/3`)
  - `tests/unit/chat/prompt-compiler-and-inspector.test.ts` (`3/3`)
  - `tests/unit/memory/conversation-memory-isolation.test.ts` (`4/4`)
- **ESLint**: `0` errors across `src/lib/admin`, `src/app/api/admin`, and `tests/unit/admin/control-centre.test.ts` (`EXIT_ESLINT=0`).
- **TypeScript**: `npx tsc --noEmit` → `0` errors (`EXIT_TSC=0`).

### Hosted Supabase Verification
- **Not executed** (no remote migration applied, no hosted credentials/CLI authorized). Do not substitute local mock/PGlite tests for hosted verification.

---

## 5. Remaining Blockers Before Production `GO`

1. Review and apply `supabase/migrations/20261231000045_admin_control_centre.sql` to the target hosted Supabase project.
2. Provision `STUDIO_ADMIN_EMAIL`, `STUDIO_ADMIN_PASSWORD` (and optional `STUDIO_ADMIN_SESSION_SECRET`) in the hosting environment.
3. Run hosted staging verification with an authenticated owner session confirming `storageBackend: "supabase"` for both Personality Studio and System Health audit logs, cross-conversation memory isolation, and live usage analytics.
