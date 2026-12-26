# Studio — Final Production Release Gate Report

Date: 2026-12-23  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`  
Target Production URL: `https://studio-zeta-seven-39.vercel.app`

---

## Final Release Decision: **NO-GO for immediate public production release** *(Ready locally; blocked only on external authorizations)*

Studio passes **all local engineering, security-config, PGlite database, 3D quality, Chat browser QA, TypeScript, ESLint, Vitest (`1211/1211`), and Next.js production build gates**. Public production release is **NO-GO** strictly because the following **external authorization gates** remain open:
1. **Supabase migrations `000032`–`000034` not yet applied/verified on staging or production.**
2. **Live `gemini-4-hydrogen` bounded benchmark (`$2.70` cap) not yet authorized/executed.**
3. **Working-tree commit selection (`145` modified, `2,208` untracked) and Vercel deployment not yet authorized.** *(Live production is currently serving an older build that predates `next.config.ts` security headers and `/api/health` `no-store`.)*

---

## 1. Strict Gate Matrix

| Gate | Status | Evidence |
| --- | --- | --- |
| **Repository integrity** | **PASSED LOCALLY** | `poc/architectural-engine` @ `b0c8677`; `0` staged, `145` modified, `2,208` untracked; `0` destructive Git commands; nested dirty repos (`studio-pascal`, `.worktrees/*`) preserved; `konva`/`react-konva` & `debug.log` removed; `npm audit`: `0` vulnerabilities. |
| **Security (headers & auth/ownership)** | **PASSED LOCALLY** *(Prod: PARTIAL)* | `next.config.ts` defines `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`. `allowConfirmedOverride` is server-only; `/api/agent/coordinator` enforces same-origin, auth, 64 KB cap, Zod, `no-store`. *Prod (`studio-zeta-seven-39.vercel.app`) serves an older build with HSTS only.* |
| **Database (`design_records` & RLS)** | **PASSED LOCALLY** / **BLOCKED (Prod)** | `20261209000032_design_records.sql` verified via PGlite (**35/35** DB tests pass). Target Supabase verification/migration blocked pending CLI/credentials & explicit authorization. |
| **Budget (`$3.00` atomic Postgres RPC)** | **PASSED LOCALLY** / **BLOCKED (Prod)** | `20261209000033_agent_budget_ledger.sql` + `20261209000034_agent_budget_authorize_lock.sql` (`numeric(12,6)`, advisory locks, idempotency, `SECURITY DEFINER`, `set search_path = ''`) verified via PGlite. Pending target Supabase apply. |
| **Hydrogen routing & live benchmark** | **PARTIAL** *(Routing: PASSED LOCALLY · Live eval: BLOCKED)* | `PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen"`, `/luna/i` rejected in prod (`src/lib/env.ts:68`), `gpt-6-luna` restricted to `NODE_ENV === "test"` + `VITEST` (`src/app/api/chat/route.ts:293`), fail-closed `resolveCoordinatorStageTarget()` (`src/lib/agent/provider-plan.ts`). Live `$2.70` benchmark awaiting explicit authorization. |
| **Architectural 3D acceptance** | **PASSED LOCALLY** | 4-tier protection (`protection.ts`), per-surface PBR `normalScale` (`pbr.ts`), grounded CPU inspection renderer (`software-render.ts`), WebGPU path-tracer (`src/features/vision/geometry3d/still-renderer.ts`), profiler (`performance.ts`: `197` draw calls, `4,448` tris, 0 warnings), dual evaluation (`quality-evaluation.ts`: `100/100`). |
| **Chat & browser reliability** | **PASSED LOCALLY** | Playwright `.next-synthetic` (`--workers=1`): **10 passed, 5 skipped, 0 failed (`EXIT_PW=0`)** across `desktop`, `tablet`, `mobile` (`chat-progress`, `chat-shell`, `workspace-journal`, `studio`). Honest indeterminate bar (`POST /api/chat` single JSON), real `AbortController` Stop, 0 console/page errors. |
| **Full regression suite** | **PASSED LOCALLY** | `npx tsc --noEmit` (`0`), `npm run lint` (`0` errors), `npx vitest run --maxWorkers=2` (**`123/123` files, `1211/1211` tests**), `npm run build` (`EXIT_BUILD=0`, `27/27` static pages). |
| **CI workflow** | **PASSED LOCALLY** *(Remote: NOT APPLICABLE / not pushed)* | [.github/workflows/ci.yml](file:///c:/prompt-enhancer/.github/workflows/ci.yml) (`node-version: 24`, `contents: read`, `npm ci`, `npm ls --depth=0`, `tsc`, `lint`, `vitest`, `build`). |
| **Deployment & rollback plan** | **PASSED LOCALLY** / **BLOCKED (Approval)** | Pre-deploy checklist, additive migration order, env var list (`STUDIO_AGENT_HMAC_SECRET` missing in local `.env.local`), and rollback plan documented below. |

---

## 2. Exact Authorization Requests Before Release

1. **Git staging & commit curation:** Approve selective staging of release source, tests, migrations (`000032`–`000034`), `next.config.ts`, `.github/workflows/ci.yml`, and docs (explicitly **excluding** `.worktrees/`, `studio-pascal/`, `.tools/`, `studio-*-benchmark/`, `studio-repair-experiments/`, and root `studio-*.json`). **Never run `git add .`.**
2. **Supabase target verification & migrations:** Authorize read-only schema check and ordered application of:
   - `supabase/migrations/20261209000032_design_records.sql`
   - `supabase/migrations/20261209000033_agent_budget_ledger.sql`
   - `supabase/migrations/20261209000034_agent_budget_authorize_lock.sql`
   *(Strictly additive tables & functions; take a Supabase point-in-time/logical backup prior to applying.)*
3. **Environment variables:** Confirm `STUDIO_AGENT_HMAC_SECRET` (≥32 chars), `GEMINI_API_KEY`, `OPENAI_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are configured in Vercel.
4. **Bounded live `gemini-4-hydrogen` benchmark (`$2.70` cap):** Authorize executing the 5-case harness (`A-residence`, `B-multistorey`, `C-curvilinear`, targeted opening edit, protected-geometry refusal; 14–21 requests, `~$0.73–$1.65` expected, `$2.70` hard cap) against staging after migrations `000032`–`000034` are live.
5. **Vercel deployment & post-deploy smoke test:** After 1–4 pass, deploy and verify `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy`, `/api/health` (`Cache-Control: no-store`), login, Chat, VISION, and `/api/agent/coordinator` `401` when unauthenticated.

---

## 3. Reconciled Reports Index
- [STUDIO-FINAL-STABILITY-BASELINE.md](file:///c:/prompt-enhancer/STUDIO-FINAL-STABILITY-BASELINE.md)
- [STUDIO-SECURITY-AND-DATABASE-REPORT.md](file:///c:/prompt-enhancer/STUDIO-SECURITY-AND-DATABASE-REPORT.md)
- [STUDIO-3D-GENERATION-BENCHMARK-REPORT.md](file:///c:/prompt-enhancer/STUDIO-3D-GENERATION-BENCHMARK-REPORT.md)
- [STUDIO-CI-AND-TESTING-REPORT.md](file:///c:/prompt-enhancer/STUDIO-CI-AND-TESTING-REPORT.md)
- [STUDIO-PRODUCTION-READINESS-REPORT.md](file:///c:/prompt-enhancer/STUDIO-PRODUCTION-READINESS-REPORT.md)
- [STUDIO-CLEANUP-CANDIDATES.md](file:///c:/prompt-enhancer/STUDIO-CLEANUP-CANDIDATES.md)
