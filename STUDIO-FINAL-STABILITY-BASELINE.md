# Studio — Final Stability Baseline & Integrity Audit

Date: 2026-12-23  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615` (`Improve Studio architectural execution and remove product usage allowances`)

## 1. Current Repository State & Git Safety

| Metric | Value | Notes |
| --- | --- | --- |
| Branch | `poc/architectural-engine` | Feature lock active (`gemini-4-hydrogen` prod; `gpt-6-luna` test-only) |
| Staged files | `0` | No commits, pushes, merges, or deployments performed |
| Modified tracked files | `145` | Includes all pre-existing user work + completed engineering phases |
| Untracked files | `2,204` | Dominated by `studio-autonomy-benchmark/` (1,873) and `.worktrees/` (21 entries / 185,880 files on disk); now includes `.github/workflows/ci.yml` |
| Registered active worktrees | `1` | `git worktree list`: `C:/prompt-enhancer` only |
| Destructive Git commands run | **None** | All pre-existing user work preserved intact |

## 2. Cleanup Completed vs. Candidates Retained

### Completed Cleanup
- **Removed verified-unused direct dependencies:** `konva` (`^10.12.0`) and `react-konva` (`^19.3.2`) remain absent from `package.json` (`deps: 30`, `devDeps: 16`, `npm audit`: `0` vulnerabilities).
- **Removed disposable local artifact:** `debug.log` (55,805 bytes, gitignored) — inspected head/tail and confirmed `secret_matches=0` (harmless Windows Chromium ANGLE/Vulkan/ReadPixels warnings only).
- **Tooling exclusions (`tsconfig.json`, `eslint.config.mjs`):** Excluded `.worktrees`, `.tools`, `studio-pascal`, and benchmark folders so `tsc --noEmit` and `npm run lint` no longer crawl unrelated trees. Zero active `src/` or `tests/` files excluded.

### Retained Candidates (See [STUDIO-CLEANUP-CANDIDATES.md](file:///c:/prompt-enhancer/STUDIO-CLEANUP-CANDIDATES.md))
- **`studio-pascal/`**: Nested Git repository on branch `codex/studio` with **97 uncommitted/untracked entries** — **must retain**.
- **`.worktrees/pascal-bun-1.4.4-clean/`**: Nested Git repo (detached HEAD) with **67 dirty entries** — **must retain**.
- **`.worktrees/pascal-studio-benchmark/`**: Nested Git repo (detached HEAD) with **66 dirty entries** — **must retain**.
- **`.worktrees/candidate-verification/`**, benchmark folders (`studio-autonomy-benchmark/`, `studio-quality-benchmark/`, `studio-repair-experiments/`, `studio-production-benchmark/`), root `studio-luna-*.json` / `studio-sol-*.json`, `.tools/` (`bun-v1.4.4`), `src/features/dashboard/*`, `src/features/vision/questions.tsx`, `src/components/chat/mascot.tsx` (test-only).

## 3. Feature Lock, Security & Database Verification

- **`gemini-4-hydrogen` production routing:** `PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen"` (`src/lib/env.ts:66`); `isGeminiModelId` explicitly rejects `/luna/i` (`src/lib/env.ts:68`).
- **`gpt-6-luna` test-only:** Restricted strictly to `NODE_ENV === "test"` + `VITEST` / `VITEST_WORKER_ID` (`src/app/api/chat/route.ts:293`).
- **`allowConfirmedOverride` server-only:** Verified across all `src/` files (including untracked) — referenced only in `src/lib/vision/tools.ts` (lines 79, 1333) and `src/lib/agent/tool-orchestrator.ts` (lines 142, 149, 269, 275, 278, 284).
- **Database migrations & RLS (verified in PGlite):**
  - `20261209000032_design_records.sql` (`design_records`, `design_record_versions`, `save_design_record()` with owner check, project ownership FK, optimistic versioning, monotonic `sceneRevision`, HMAC + SHA-256 integrity).
  - `20261209000033_agent_budget_ledger.sql` (`agent_budget_sessions`, `agent_budget_ledger`, `authorize_agent_budget_session()`, `reserve_agent_budget()`, `settle_agent_budget()` enforcing exact `numeric(12,6)` `$3.00` cap, idempotency keys, advisory locks, `SECURITY DEFINER`, `set search_path = ''`, restricted `EXECUTE`).
  - `20261209000034_agent_budget_authorize_lock.sql` (per-user advisory lock closing concurrent 3-session / `$9.00` race).
  - All **35 / 35** DB/RLS PGlite tests pass (`agent-persistence` 7, `rls` 12, `chat-artifacts` 8, `model-revisions` 7, `account-export` 1).
- **Dependencies:** `npm audit` reports **0 vulnerabilities** (`info/low/moderate/high/critical: 0`).

## 4. Final Verification Matrix

| Check | Status | Evidence |
| --- | --- | --- |
| `npx tsc --noEmit` (full repo) | **Implemented and verified** | `EXIT_TSC=0` |
| `npm run lint` (full repo) | **Implemented and verified** | `EXIT_LINT=0` (`0` errors; warnings in vendored JS + 1 unused var in `playwright.phase4-1.config.ts`) |
| DB & RLS PGlite suite (5 files) | **Implemented and verified** | **`35 / 35` passed** (`9.59s`) |
| Full Vitest suite (123 files) | **Implemented and verified** | **`1211 / 1211` passed (`EXIT_VITEST=0`, `150.69s`)** |
| Production build `npm run build` | **Implemented and verified** | **`EXIT_BUILD=0`** (`TypeScript 10.4s`, `27/27` static pages; non-blocking `@pascal-app/core` `import.meta` warnings) |
| Playwright Chat QA (`chat-progress`, `chat-shell`, `workspace-journal`, `--workers=1`) | **Implemented and verified (prior run)** | `5 / 5` passed (`1` skipped, `EXIT_PW=0`); 6 screenshots inspected in `docs/validation/chat-progress/` |
| Playwright `studio.spec.ts` (`desktop`, `tablet`, `--workers=1`) | **Implemented and verified (prior run)** | `2 / 2` passed (`2` skipped, `EXIT_STUDIO_PW=0`) |
| GitHub Actions CI workflow (`.github/workflows/ci.yml`) | **Implemented (not yet run on GitHub)** | Created for `node-version: 24` running `npm ci`, `npm ls --depth=0`, `tsc`, `lint`, `vitest`, `build` |
| Read-only prod smoke check (`studio-zeta-seven-39.vercel.app`) | **Verified (read-only)** | `/` → `307 /login`, `/login` → `200`, `/api/health` → `200`, `HSTS` present; no `CSP`/`X-Frame-Options`/`X-Content-Type-Options` headers observed |
| Live `gemini-4-hydrogen` quality & `$3.00` cost benchmark | **Blocked / Awaiting explicit authorization** | No paid API calls executed; plan in [STUDIO-3D-GENERATION-BENCHMARK-REPORT.md](file:///c:/prompt-enhancer/STUDIO-3D-GENERATION-BENCHMARK-REPORT.md) |
| Apply Supabase migrations `000032`–`000034` to production | **Awaiting explicit authorization** | Verified locally via PGlite only |
| Production deployment (`studio-zeta-seven-39.vercel.app`) | **Awaiting explicit authorization** | No deploy performed |

## 5. Related Finalization Reports
- [STUDIO-CLEANUP-CANDIDATES.md](file:///c:/prompt-enhancer/STUDIO-CLEANUP-CANDIDATES.md)
- [STUDIO-SECURITY-AND-DATABASE-REPORT.md](file:///c:/prompt-enhancer/STUDIO-SECURITY-AND-DATABASE-REPORT.md)
- [STUDIO-3D-GENERATION-BENCHMARK-REPORT.md](file:///c:/prompt-enhancer/STUDIO-3D-GENERATION-BENCHMARK-REPORT.md)
- [STUDIO-CI-AND-TESTING-REPORT.md](file:///c:/prompt-enhancer/STUDIO-CI-AND-TESTING-REPORT.md)
- [STUDIO-PRODUCTION-READINESS-REPORT.md](file:///c:/prompt-enhancer/STUDIO-PRODUCTION-READINESS-REPORT.md)
