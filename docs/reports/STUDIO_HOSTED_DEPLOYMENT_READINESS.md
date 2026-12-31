# Studio — Deployment Readiness & Hosted Staging Certification

Date: 2027-01-01  
Project: Studio (`poc/architectural-engine` @ `e17d230`)  
Frontend: Official LibreChat v0.9.0 (sole application frontend at `/app` → `/librechat-app/`)  
Remote Mutations Performed: **None** (no deploy, no remote migration, no hosted secret mutation)

---

## 1. Executive Summary & Separate Verdicts

| Readiness Dimension | Verdict | Basis |
|---|---|---|
| **Local application readiness** | **PASS** | Two-phase LibreChat streaming renders normal assistant bubble (`01-assistant-bubble.png`), `Vitest 7/7 files (26/26 tests)`, `ESLint 0`, `tsc --noEmit 0`, `next build --webpack` **`73/73` pages** |
| **Hosting architecture readiness** | **CONDITIONAL PASS** | No hosting config committed yet (`vercel.json`, `railway.json`, `Dockerfile` all absent). Architecture best fits **persistent single-process Node.js (Railway)** |
| **Environment readiness** | **BLOCKED** | 4 required server secrets missing from `.env.local` (`STUDIO_LIBRECHAT_BRIDGE_TOKEN`, `STUDIO_DESIGN_RECORD_HMAC_KEY`, `STUDIO_ADMIN_EMAIL`, `STUDIO_ADMIN_PASSWORD`) and unprovisioned in hosting |
| **Database readiness** | **CONDITIONAL PASS** | 28 ordered SQL migrations complete through `20261231000045_admin_control_centre.sql` (verified locally in PGlite); target host `qrksfwhwrwfcmxjfakiu.supabase.co` not yet confirmed as staging |
| **Authentication readiness** | **PASS (local) / NOT VERIFIED (hosted)** | Supabase SSR auth + RLS + stateless HMAC-signed `HttpOnly` admin cookies verified locally |
| **Security readiness** | **PASS** | Zero secret exposure in client bundles/API responses, masked provider keys (`••••xxxx`), redacted audit metadata, strict RLS + `userId` ownership on `streamId` |
| **Hosted staging readiness** | **BLOCKED** | Awaiting confirmed staging Supabase target, secret provisioning, and hosting provider selection |
| **Production readiness** | **NOT VERIFIED** | Hosted staging E2E has not been executed yet |

---

## 2. Verified Deployment Architecture

```mermaid
flowchart LR
  U[Browser: Desktop / Mobile] --> LC[Next.js + Official LibreChat v0.9.0 SPA]
  LC --> POST[POST /api/librechat-fe/agents/chat/:endpoint]
  POST --> JOBS[In-Memory generation-jobs.ts]
  POST --> PIPE[Studio Backend: ask + completions-handler + turn-executor]
  PIPE --> AI[OpenRouter / Gemini A-C / Groq / NVIDIA NIM]
  LC --> GET[GET /api/librechat-fe/agents/chat/stream/:streamId]
  GET --> JOBS
  PIPE --> SB[(Supabase Auth + Postgres RLS)]
  ADM[Owner /admin Control Centre] --> SB
```

- **Build command**: `npm run build` (`next build --webpack`)
- **Start command**: `npm run start` (`next start`)
- **In-memory state requiring single-process affinity (or Redis/Supabase on multi-instance serverless)**:
  - `src/features/librechat-integration/generation-jobs.ts` (5-min TTL active stream jobs + replay buffer)
  - `src/lib/admin/audit-log.ts` (runtime cache alongside durable Supabase `admin_audit_events`)
  - `src/lib/admin/inspector-store.ts` (ephemeral diagnostic buffer, max 40 snapshots)
- **Persistent filesystem usage**: `data/studio-personality-versions.json` fallback only (authoritative store once migration `20261231000045` is applied is Supabase `admin_personality_versions`).

---

## 3. Environment Readiness Matrix (Secret Values Never Printed)

| Variable | Required For | Local (`.env.local`) | Staging / Prod |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase client/SSR | **SET** (`len=40`) | Verify target project |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase anon/SSR | **SET** (`len=46`) | Verify |
| `NEXT_PUBLIC_APP_URL` | App origin | **SET** (`len=21`) | Set hosted URL |
| `OPENROUTER_API_KEY` | Free-tier default routing | **SET** (`len=73`) | Provision (server-only) |
| `GEMINI_API_KEY` / `GEMINI_API_KEY_B` / `GEMINI_API_KEY_C` | Native Gemini A/B/C | **SET** (`len=53` each) | Provision (server-only) |
| `GROQ_API_KEY` | Native Groq | **SET** (`len=56`) | Provision (server-only) |
| `NVIDIA_API_KEY` | Native NVIDIA NIM | **SET** (`len=70`) | Provision (server-only) |
| `STUDIO_LIBRECHAT_BRIDGE_TOKEN` | Trusted bridge signing | **MISSING** | **Required** (≥32 chars) |
| `STUDIO_DESIGN_RECORD_HMAC_KEY` | DesignRecord HMAC | **MISSING** | **Required** (≥32 chars) |
| `STUDIO_ADMIN_EMAIL` | `/admin` owner login | **MISSING** | **Required** |
| `STUDIO_ADMIN_PASSWORD` | `/admin` owner password | **MISSING** | **Required** |
| `STUDIO_ADMIN_SESSION_SECRET` | `/admin` cookie signing | **MISSING** | Recommended (≥32 chars) |
| `STUDIO_ENABLE_PROMPT_INSPECTOR` | Dev prompt inspection | **MISSING** | Leave `0`/unset in prod |

---

## 4. Supabase Staging Readiness

- **Total SQL Migrations**: **`28`** files in `supabase/migrations/`.
- **Latest Migration**: `20261231000045_admin_control_centre.sql` (adds `admin_personality_versions`, `admin_audit_events`, atomic `save_admin_personality_version` & `rollback_admin_personality_version` RPCs with advisory locks and SQLSTATE `40001` conflict check, strict `owner_id = auth.uid()` RLS).
- **Status**: Validated locally on PGlite; **NOT applied remotely** pending explicit confirmation that `qrksfwhwrwfcmxjfakiu.supabase.co` is the intended target.

---

## 5. Hosting Recommendation

| Criterion | Persistent Node.js (Railway) | Serverless (Vercel) |
|---|---|---|
| Next.js compatibility | **High** (`next build --webpack` + `next start`) | High |
| Persistent process support | **Yes (native)** | No |
| SSE reliability (long-lived) | **High** | Function timeout limits |
| In-memory `generation-jobs.ts` | **Works natively (no Redis needed)** | **Breaks across instances** (needs Redis/Supabase job store) |
| Operational simplicity | **Very High** (1 service + existing Supabase) | Requires extra job-store service |

**Recommendation**: Deploy Studio to **Railway (single persistent Node.js service)** first. It preserves the entire working two-phase streaming architecture unchanged, supports long-lived SSE without serverless timeouts, avoids paying for Redis on day one, and pairs cleanly with hosted Supabase.

---

## 6. First Authorized Staging Deployment Checklist

1. **Confirm Supabase target project** (verify whether `qrksfwhwrwfcmxjfakiu.supabase.co` is staging or create/link a dedicated staging project).
2. **Apply pending migration**: `supabase db push` (adds `admin_personality_versions`, `admin_audit_events`, atomic RPCs, RLS).
3. **Provision server-only env vars** in Railway (including the 4 missing `STUDIO_*` secrets listed in Section 3).
4. **Deploy with build/start commands**: `npm run build` / `npm run start`.
5. **Execute hosted acceptance tests**:
   - Auth login/logout/session expiry & `/admin/login`.
   - Two-phase live chat (`POST /agents/chat/Studio` → `GET /stream/:streamId`), reload persistence, 2-conversation memory isolation.
   - `/admin` Personality Studio save → reload → atomic rollback + `auditStorageBackend: "supabase"`.
   - Confirm masked provider keys and zero secrets in browser payloads.
