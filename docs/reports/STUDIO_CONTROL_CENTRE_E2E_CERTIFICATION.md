# Studio Personal Control Centre — Live Browser E2E Certification

Date: 2026-12-31  
Target: `/admin` Personal Control Centre (local isolated stack)  
Final Verdict: **CONDITIONAL GO**

> **Local verification passed cleanly across auth, all 8 Control Centre sections, personality edit/save/reload/rollback, masked provider keys, `$0` local benchmarks, mobile responsiveness, and a `$0` live free-tier AI completion.**  
> **Verdict is `CONDITIONAL GO`** because hosted deployment items remain (provisioning `STUDIO_ADMIN_EMAIL` / `STUDIO_ADMIN_PASSWORD` in production env and moving in-memory audit/inspector/health buffers to Supabase for multi-instance serverless persistence).

---

## 1. Environment & Execution Details

- **Frontend / Server**: Next.js `16.5.0` dev server (`next dev --webpack -p 3000`) accessed via `http://localhost:3000`
- **Database**: Isolated local PGlite mock Supabase (`tests/mock-supabase/server.mjs`, port `54329`) — **no hosted Supabase mutations**
- **Admin Auth**: Temporary process-scoped env vars (`STUDIO_ADMIN_EMAIL`, `STUDIO_ADMIN_PASSWORD`, `STUDIO_ENABLE_PROMPT_INSPECTOR=1`) — **`.env.local` untouched, zero secrets printed**
- **Browser**: Headless Playwright Chromium (`1440×900` desktop, `390×844` mobile)
- **Live AI Check**: OpenRouter free tier (`nvidia/nemotron-3-ultra-550b-a55b:free`, `$0` cost)

---

## 2. Browser E2E Results (All 8 Sections + Auth + Mobile)

| Check | Result | Evidence |
|---|---|---|
| Unauthenticated `/admin` redirect | **PASS** | `307` → `/admin/login` (`admin-00-login.png`) |
| Unauthenticated `/api/admin/**` protection | **PASS** | **8/8** routes returned HTTP `401` |
| Wrong admin password rejected | **PASS** | `401 {"error":"Invalid admin credentials."}` displayed |
| Env-var admin login | **PASS** | Issued `HttpOnly` signed cookie, landed on `/admin` |
| **Overview** | **PASS** | Rendered `nemotron-3-ultra-550b-a55b:free`, `6/6 accounts configured`, honest `Degraded` DB status (RLS denied unauthed Supabase JWT), real audit log entries (`admin-01-overview.png`) |
| **Personality Studio** | **PASS** | Temporary edit → `Save & Activate` → verified marker inside compiled prompt → persisted across `page.reload()` → rolled back cleanly to baseline `v1` (`admin-02-personality.png`) |
| **Memory Observatory** | **PASS** | Global / Conversation / Active Runtime tabs rendered with empty-state honesty when no Supabase JWT is active (`admin-03-memory.png`) |
| **Prompt Inspector** | **PASS** | Clearly badged `Local Reconstructed Preview`, `Env Flag: Enabled`, ordered `#1 system` message (`11358 chars`), copy control (`admin-04-inspector.png`) |
| **AI Providers** | **PASS** | All `6/6` accounts (`Gemini A/B/C`, `Groq`, `NVIDIA NIM`, `OpenRouter`) shown `Configured` with masked hints only (`••••xxxx`), **0** leaked key prefixes (`sk-or-v1-`, `gsk_`, `nvapi-`), full 16-model registry table (`admin-05-providers.png`) |
| **Usage Analytics** | **PASS** | Explicit `Confirmed: 0` / `Estimated: 0` / `Unavailable: 0` provenance badges, honest empty rollups (`admin-06-usage.png`) |
| **Experiments & Benchmarks** | **PASS** | Listed all `13` preserved `docs/reports/*.md` reports, live test button disabled before checkbox confirmation, `$0` local prompt & memory isolation benchmark returned `status: "passed"` in `1ms` (`memoryIsolationPassed: true`, `excludedCrossConversationRecords: 1`) (`admin-07-benchmarks.png`) |
| **System Health** | **PASS** | Honest `DATABASE CONNECTIVITY: Error (8ms ping)` under RLS without Supabase user JWT, `7` error buckets all `0`, `8` real audit entries recorded (`admin-08-health.png`) |
| **Mobile Layout (`390×844`)** | **PASS** | Clean single-column responsive layout with drawer toggle and `← Chat` button (`admin-09-mobile.png`) |
| **LibreChat Boundary** | **PASS** | `/app` remained standalone (`307 → /login?next=%2Fapp`), no iframe or duplicate chat shell |

**Browser Errors**: `pageErrors: []`, `failedRequests: []`. Only console error was the intentional wrong-password `401` test.

---

## 3. Live Free-Tier AI Integration Check (`$0` Cost)

- **Endpoint**: OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free`
- **HTTP Status / Finish**: `200` / `stop` (`2,369ms` latency)
- **Prompt Scopes Tested**: Expressive Studio personality + `GLOBAL MEMORY` (`Zuhaira`, B.Arch) + `CONVERSATION MEMORY` (`8m` courtyard width)
- **Visible Response**: `"Your courtyard struts in at a confident 8 meters—just wide enough for drama, narrow enough to keep the acoustics spicy."`
- **Reported Usage**: `105` prompt tokens, `89` completion tokens (`59` reasoning), `194` total tokens, **`$0` cost**.

---

## 4. Persistence & Serverless Readiness Audit

| Module | Current Storage | Restart Behaviour | Multi-Instance Serverless Behaviour |
|---|---|---|---|
| `src/lib/admin/auth.ts` | Stateless HMAC-SHA256 signed `HttpOnly` cookie verified against env vars | **Survives restarts** | **Serverless-safe** across instances when env vars match |
| `src/lib/admin/personality-store.ts` | Local JSON file (`data/studio-personality-versions.json`) + in-memory cache | Survives on single persistent disk | Ephemeral / per-instance on read-only serverless hosts (Vercel) |
| `src/lib/admin/audit-log.ts` | Bounded in-memory ring buffers (`globalThis`, max `120` audit / `100` health events) | **Lost on restart** | **Per-instance only** |
| `src/lib/admin/inspector-store.ts` | Bounded in-memory ring buffer (`globalThis`, max `40` snapshots) | **Lost on restart** | **Per-instance only** |

**Minimal Durable Persistence Recommendation (not yet migrated):**
- Add one compact `admin_personality_versions` table in Supabase for durable version history across serverless instances.
- Add one compact `admin_audit_events` table for sensitive mutation history if multi-instance auditing is required in production.
- Keep `inspector-store` in-memory (ephemeral diagnostic buffer) or opt-in table only when `STUDIO_ENABLE_PROMPT_INSPECTOR=1`.

---

## 5. Errors Found & Resolved During Live E2E

1. **`127.0.0.1` vs `localhost` HMR hydration**: Accessing `next dev --webpack` via `http://127.0.0.1:3000` rejected the HMR websocket (`ERR_INVALID_HTTP_RESPONSE`) and prevented React hydration on `/admin/login`. Accessing via `http://localhost:3000` connected `[HMR]` and hydrated cleanly with zero errors.
2. **Playwright reload wait**: `page.reload({ waitUntil: "networkidle" })` timed out due to the persistent dev HMR websocket. Switched to `domcontentloaded` + element hydration wait.
3. **Temp file cleanup**: Removed temporary `data/studio-personality-versions.json` generated during the E2E edit/rollback roundtrip so the repository remains on its clean baseline prompt.

---

## 6. Captured Screenshots

Stored in conversation artifacts directory:
- `admin-00-login.png`
- `admin-01-overview.png`
- `admin-02-personality.png`
- `admin-03-memory.png`
- `admin-04-inspector.png`
- `admin-05-providers.png`
- `admin-06-usage.png`
- `admin-07-benchmarks.png`
- `admin-08-health.png`
- `admin-09-mobile.png`

---

## 7. Remaining Blockers Before Production `GO`

1. Provision `STUDIO_ADMIN_EMAIL`, `STUDIO_ADMIN_PASSWORD` (and optional `STUDIO_ADMIN_SESSION_SECRET`) in `.env.local` and hosting environment.
2. Optionally back `personality-store` and `audit-log` with Supabase tables if deploying to multi-instance serverless hosting.
3. Run hosted staging verification with a simultaneous Supabase owner JWT so Overview/Memory/Usage/Health display live hosted DB records.
