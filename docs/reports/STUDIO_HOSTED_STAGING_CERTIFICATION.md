# Studio Personal Control Centre — Hosted Staging Certification & Production GO/NO-GO

Date: 2026-12-31  
Branch / HEAD: `poc/architectural-engine` @ `e17d230` (existing dirty working tree preserved)  
Final Verdict: **CONDITIONAL GO**

> **What was fixed and proven locally:** Caught and resolved a real non-atomic two-step update/insert risk in `savePersonalityVersionDurable()` and `rollbackPersonalityVersionDurable()` by adding atomic PostgreSQL RPC functions (`save_admin_personality_version`, `rollback_admin_personality_version`) with advisory transaction locks and optimistic `40001` conflict rejection. Verified the real DDL, atomic transitions, stale-version conflict, rollback, and cross-user RLS isolation in PostgreSQL-compatible PGlite (`EXIT_PGLITE=0`), alongside Vitest (`4/4` files, `16/16` tests), ESLint (`0` errors), and TypeScript (`0` errors).  
> **Why verdict is `CONDITIONAL GO` (not `GO`):** Hosted target `qrksfwhwrwfcmxjfakiu.supabase.co` cannot be positively confirmed as staging, and neither `supabase` CLI nor `vercel` CLI is installed in this environment. No remote migration or mutation was performed, and **local PGlite verification is explicitly NOT substituted for hosted Supabase verification**.

---

## 1. Environment & Target Identification

- **Configured Supabase Host**: `qrksfwhwrwfcmxjfakiu.supabase.co`
- **Target Classification**: **Unverified (cannot confirm staging vs production)** → stopped before any remote mutations per execution rules.
- **CLIs Available**: `supabase` CLI: **Not installed** | `vercel` CLI: **Not installed**
- **Remote Mutations Performed**: **None**

---

## 2. Database Migration & Atomicity Hardening

File updated: `supabase/migrations/20261231000045_admin_control_centre.sql`  
Caller updated: `src/lib/admin/personality-store.ts`

### Atomic Defect Fixed
Previously, `savePersonalityVersionDurable()` and `rollbackPersonalityVersionDurable()` executed separate `UPDATE is_active = false` and `INSERT is_active = true` calls over PostgREST, risking zero active versions on partial failure or race.

### Solution Implemented
- Added `public.save_admin_personality_version(p_id, p_content, p_note, p_author, p_expected_version)` (`security invoker`, `set search_path = ''`):
  - Enforces `auth.uid() IS NOT NULL` (`42501`).
  - Serializes concurrent owner writes via `pg_advisory_xact_lock(hashtextextended(v_owner::text || ':admin_personality', 0))`.
  - Validates `p_expected_version` against `max(version)` and raises SQLSTATE `40001` (`personality_version_conflict`) → mapped to HTTP **`409`** in `/api/admin/personality`.
  - Deactivates previous active row and inserts new active row inside **one atomic transaction**.
- Added `public.rollback_admin_personality_version(p_new_id, p_target_version_id, p_author)` with the same advisory lock, ownership check (`P0002` when not owned), and atomic deactivation/insert.
- Locked down execution permissions: `revoke all ... from public; grant execute ... to authenticated;`.

### Local PostgreSQL (PGlite) Proof (NOT Hosted Verification)
- `v1` saved as version `1`; `v2` saved as version `2`
- `activeCountAfterV2`: **`1`** (invariant holds)
- Stale `expectedVersion: 1` rejected with SQLSTATE **`40001`**
- Atomic rollback to `v1` created version **`3`** with `is_active: true`, `rolled_back_from_version: 1`
- Second user (`22222222-...`) RLS checks:
  - `otherUserPersonalityRows`: **`0`**
  - `otherUserAuditRows`: **`0`**
  - `otherUserRollbackError`: **`P0002`**

---

## 3. Security & Auth Status

- `src/lib/admin/auth.ts`:
  - Env-var driven (`STUDIO_ADMIN_EMAIL`, `STUDIO_ADMIN_PASSWORD`, optional `STUDIO_ADMIN_SESSION_SECRET`).
  - Constant-time SHA-256 comparison (`crypto.timingSafeEqual`).
  - HMAC-SHA256 signed `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookie (`studio_admin_session`, 12h TTL).
  - Fails closed (`503` / `401` / redirect to `/admin/login`) when unset, invalid, tampered, or expired.
- `src/lib/admin/audit-log.ts`:
  - Secret redaction verified for keys (`apiKey`, `password`, `secret`, `token`, `cookie`, `authorization`, `bearer`, `credential`) and secret-shaped strings (`sk-or-v1-*`, `gsk_*`, `nvapi-*`, `AQ.*`, `AIza*`).
  - Append-only RLS (`SELECT` / `INSERT` only — no `UPDATE` or `DELETE` policies).
- `src/lib/admin/inspector-store.ts`:
  - Intentionally ephemeral in-memory buffer (`40` snapshots), gated by `STUDIO_ENABLE_PROMPT_INSPECTOR=1`.

---

## 4. Test & Verification Results

- **PGlite Migration & Atomic RPC Proof**: **PASS** (`EXIT=0`)
- **Vitest**: **`4/4` files, `16/16` tests passed** (`1.50s`):
  - `tests/unit/admin/control-centre.test.ts` (`6/6`)
  - `tests/unit/chat/studio-personality.test.ts` (`3/3`)
  - `tests/unit/chat/prompt-compiler-and-inspector.test.ts` (`3/3`)
  - `tests/unit/memory/conversation-memory-isolation.test.ts` (`4/4`)
- **ESLint**: **`0` errors** across `src/lib/admin`, `src/app/api/admin`, and `tests/unit/admin/control-centre.test.ts`
- **TypeScript**: `npx tsc --noEmit` → **`0` errors** (`EXIT_TSC=0`)
- **Prior Local Browser E2E** (from `STUDIO_CONTROL_CENTRE_E2E_CERTIFICATION.md`): `8/8` sections, `8/8` unauth API `401`s, login/logout, personality edit/reload/rollback, masked `6/6` provider accounts, `$0` benchmark, mobile `390×844`, `pageErrors: []`, `failedRequests: []`.

---

## 5. Exact Remaining Action to Apply Hosted Migration (Requires Explicit Owner Approval)

1. Confirm whether `qrksfwhwrwfcmxjfakiu.supabase.co` is your intended target project (or link the dedicated staging project first).
2. Provision in hosting environment:
   - `STUDIO_ADMIN_EMAIL`
   - `STUDIO_ADMIN_PASSWORD`
   - `STUDIO_ADMIN_SESSION_SECRET` (optional)
3. Apply migration explicitly (after confirming target):
   ```powershell
   supabase db push
   ```
   (Adds `admin_personality_versions`, `admin_audit_events`, RLS policies, and the two atomic RPC functions. Does not modify existing tables or user data.)
4. Run hosted staging checks confirming `storageBackend: "supabase"` for Personality Studio, `auditStorageBackend: "supabase"` for System Health, stale `expectedVersion` → HTTP `409`, and two-conversation memory isolation.

---

## 6. Final Verdict

**CONDITIONAL GO** — All code, atomic transaction safety, RLS policies, secret redaction, and local proofs are complete and passing. Hosted staging verification cannot be performed from this environment without confirming the target project and providing authorised CLI/staging access.
