# Studio — Final Release Package Audit

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`  
Status: **Resolved locally — `GO FOR RELEASE REVIEW`** *(still requires separate owner authorizations before any commit, push, migration, benchmark, or deploy)*

---

## 1. Resolution of Prior Audit Blockers

| Prior Blocker | Resolution | Verification |
| --- | --- | --- |
| Missing `src/components/shell/mark.tsx`, `src/features/vision/architectural-agent.tsx`, `src/lib/architecture/assemblies.ts`, `.env.example`, and unclassified `99` `src/` + `34` `tests/` files | **Resolved** in [STUDIO-RELEASE-FILE-MANIFEST.md](file:///c:/prompt-enhancer/STUDIO-RELEASE-FILE-MANIFEST.md): `207` `INCLUDE`, `46` individual + `2,105` archive `EXCLUDE`, `0` `BLOCKED`. | `check-imports.cjs` scanned `807` files in `src/`: **`0` unresolved local imports**. |
| Wrong HMAC env var name (`STUDIO_AGENT_HMAC_SECRET`) & missing OpenAI Vision / app URL env vars | **Resolved** in [STUDIO-RELEASE-AND-ROLLBACK-PLAN.md](file:///c:/prompt-enhancer/STUDIO-RELEASE-AND-ROLLBACK-PLAN.md): corrected to **`STUDIO_DESIGN_RECORD_HMAC_KEY`** (`src/lib/agent/design-record-store.ts:14`, `.env.example:10`) and added full `process.env` inventory. | Verified via `Select-String` across all of `src/` and `src/lib/env.ts` + `src/lib/vision/analysis-provider.ts`. |
| Migration rollback risk for `20261208000031`–`20261209000034` | **Documented** in full migration dependency & rollback risk matrix (`000031` classified **Destructive / Not trivially reversible**; `000032`–`000033` **Conditionally safe / Destructive if data exists**; `000034` **Safe**). | SQL inspected line-by-line; `35/35` PGlite DB tests passed in this task. |

---

## 2. Package Dependency & Feature-Lock Integrity

- **Local import closure:** `807` files in `src/` scanned → **`0` unresolved local imports**.
- **Required untracked files verified in `INCLUDE`:**
  - `src/components/shell/mark.tsx` (imported by `message-list.tsx`, `progress-indicator.tsx`, `welcome-screen.tsx`)
  - `src/features/vision/architectural-agent.tsx` (imported by `src/features/vision/studio.tsx:31`)
  - `src/lib/architecture/assemblies.ts` (imported by `src/lib/model/operations.ts:17`)
- **Excluded items preserved untouched:** `studio-pascal/` (`codex/studio`, 97 dirty), `.worktrees/pascal-bun-1.4.4-clean/` (67 dirty), `.worktrees/pascal-studio-benchmark/` (66 dirty), `studio-*-benchmark/`, `studio-repair-experiments/`, root `studio-*.json`, `.tools/`, `playwright.phase4-1.config.ts`, `tsconfig.floor-plan-check.json`, `tests/phase4-1/*`, and root `STUDIO-*.md` reports.
- **Feature lock:** `gemini-4-hydrogen` production only; `gpt-6-luna` test-only (`NODE_ENV === "test"` + `VITEST`).

---

## 3. Verification Performed During This Task

| Check | Result | Scope / Notes |
| --- | --- | --- |
| `npx tsc --noEmit` | **PASS (`EXIT_TSC=0`)** | Newly executed across full repo (`tsconfig.json`) |
| `npm run lint` | **PASS (`EXIT_LINT=0`)** | Newly executed (`0` errors; `106` warnings in vendored JS + `playwright.phase4-1.config.ts`) |
| Targeted Vitest suite (18 files: `db/*`, `agent/*`, `chat/progress-indicator`, `geometry/*`) | **17 / 18 passed (`100 / 101`)**; `capture-evidence.test.ts` timed out at `5000ms` under 18-worker contention, then **PASS (`1/1`, `1248ms`)** standalone | Newly executed (`35/35` PGlite DB/RLS tests passed; all `9` agent files passed) |
| `npm run build` | **PASS (`EXIT_BUILD=0`)** | Newly executed (`TypeScript 21.9s`, `27/27` static pages) |
| Full Vitest suite (`123/123` files, `1211/1211` tests) & Playwright (`10` passed, `5` skipped) | **Historical (prior task in this session)** | Not re-run in this audit; no code files changed since |
| Remote Vercel deployment SHA & remote Supabase migration history | **BLOCKED** | `vercel`, `gh`, `supabase` CLIs not installed locally |
