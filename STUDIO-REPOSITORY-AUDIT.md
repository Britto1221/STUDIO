# Studio Repository Audit — Phase 3A

Date: 2026-12-22  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615` (`Improve Studio architectural execution and remove product usage allowances`)

## 1. Baseline State

- **Staged changes:** 0
- **Modified tracked files (pre-existing + Phase 3A):** 139 modified before Phase 3A (left preserved untouched except targeted `tsconfig.json`, `eslint.config.mjs`, and `src/lib/vision/tools.ts` edits).
- **Untracked files:** 2,143 (dominated by `studio-autonomy-benchmark/` with 1,873 files, `studio-quality-benchmark/` with 75, `studio-repair-experiments/` with 66, `studio-production-benchmark/` with 27, `.worktrees/` with 21 untracked entries / 185,880 files on disk including nested `node_modules`).
- **Application code inventory:**
  - `src/`: 801 files (312 `.ts`/`.tsx`/`.mts`)
  - `tests/`: 3,908 files (161 `.ts`/`.tsx`/`.mts`)
  - `scripts/`: 3 `.mjs` scripts (`audit-monument-builders.mjs`, `curate-aat.mjs`, `import-monument-catalogue.mjs`)
  - `supabase/`: 16 files (migrations + config)
  - API routes: 9 routes under `src/app/api/`
  - App Router pages: 22 `page.tsx` routes under `src/app/`
  - CI/CD configs (`.github/`, `vercel.json`, `Dockerfile`): **none present**

## 2. Architecture Verification

Studio retains its canonical pipeline with **no parallel geometry engine**:

```
Architectural input / Drawings
  → Vision interpretation (src/lib/vision/analysis-provider.ts, openai-analysis.ts, src/lib/gemini/vision.ts)
  → Spatial program (src/lib/vision/spatial-program.ts)
  → Construction plan & compiler (src/lib/vision/construction-schema.ts, construction.ts)
  → Canonical Geometry & ModelOperations (src/lib/vision/schemas.ts, src/lib/model/operations.ts)
  → 3D Viewer & Pascal preview (src/lib/geometry/reference-scene.ts, geometry-studio.tsx, pascal-preview.tsx)
  → Deterministic inspection (src/lib/architecture/inspect.ts)
  → Targeted corrections (apply_targeted_correction / src/lib/model/correction.ts)
```

Model/provider routing preserved:
- Production chat/3D coordination default: `gemini-4-hydrogen` (`src/lib/env.ts`, `src/lib/gemini/pricing.ts`).
- `gpt-6-luna` remains strictly blocked outside isolated local test/eval harnesses.
- Drawing analysis default: OpenAI (`src/lib/vision/analysis-provider.ts`) when configured via server env vars.
- Phase 1–2 Coordinator (`src/lib/agent/*`) wraps existing tools without modifying existing geometry schemas.

## 3. Audit Findings

| ID | Category | Severity | Affected Files / Areas | Finding | Recommended Action |
| --- | --- | --- | --- | --- | --- |
| A-01 | Build / Tooling | **High** | `tsconfig.json`, `eslint.config.mjs` | `.worktrees/` (185,880 files, 76,242 TS), `studio-pascal/` (99,313 files, 38,320 TS), `.tools/`, and benchmark folders were **not excluded** from `tsconfig.json` or `eslint.config.mjs`, causing `tsc --noEmit` to OOM/timeout and `eslint` to crawl unrelated trees. | **Fixed in Phase 3A:** Added explicit exclusions to both configs. Full-repo `tsc --noEmit` now passes cleanly (`EXIT_TSC=0`, 1m21s). |
| A-02 | Security | **High** | `src/lib/vision/tools.ts:1321` | `apply_targeted_correction` accepted `WireOperation` (including `acknowledge`) without stripping `acknowledge` inside the tool itself, relying on callers (`chat/route.ts`, `sanitisePlan()`, `tool-orchestrator.ts`) to strip it. | **Fixed in Phase 3A:** Added server-only `allowConfirmedOverride?: boolean` on `ArchitecturalToolContext`; `apply_targeted_correction` now strips `acknowledge` unless explicitly allowed. |
| A-03 | Security / Billing | **High** | `supabase/migrations/20261207000030_ai_usage_metering.sql`, `20261208000031_rpc_idempotency.sql` | Active DB RPCs removed period/cost quotas ("Product usage does not impose period quotas"). Concurrent HTTP requests across tabs can still race past any in-memory USD cap. | **Open (requires DB migration plan):** Add atomic Postgres-side `$3.00` session USD reservation RPC before live autonomous rollout. |
| A-04 | Unused Dependencies | **Low** | `package.json` (`konva`, `react-konva`) | Zero references in `src/`, `tests/`, `scripts/`, or config files; `npm ls konva react-konva` confirms nothing else depends on them. | **Documented, not removed** (left untouched pending user approval since this is a major canvas dependency removal). |
| A-05 | Dead / Unreferenced Code | **Low** | `src/features/dashboard/*`, `src/features/vision/questions.tsx` | `dashboard-client.tsx` (and `features/dashboard/actions.ts`) and `ClarificationQuestion` (`src/features/vision/questions.tsx`) have zero imports across `src/`, `tests/`, and `e2e`. `src/components/chat/mascot.tsx` is referenced only in `tests/unit/chat/gen-ui.test.tsx`. | **Documented, not deleted** (confirm whether intended for upcoming UX or safe to archive). |
| A-06 | Circular Dependencies | **Low** | `src/lib/architecture/vendor/monuments/{details,monuments}/*.js` | 112 unique runtime circular dependencies found — **100% inside vendored Monuments of India pairs** (`details/*.js <-> monuments/*.js`). **0** non-vendored runtime cycles in Studio code. | Leave vendored files intact; no action required. |
| A-07 | Security / Hygiene | **Low–Med** | `src/app/layout.tsx:51`, `src/components/chat/gen-ui/cards.tsx:109`, `src/features/calculators/workbench.tsx:240` | 3 `dangerouslySetInnerHTML` usages verified: `themeScript` is a static string; calculator SVGs use `esc()` from `src/lib/calc/svg.ts`. 0 `console.log`, 0 `: any`/`as any`, 0 `@ts-ignore`/`@ts-expect-error`, 0 `child_process` calls in `src/`. | Acceptable; keep SVG builder output escaped. |
| A-08 | `eval` / `new Function` | **Low** | `src/lib/image-processing/opencv-browser-loader.cjs` | Only `new Function` hit in `src/` is the webpack/turbopack build-time patch loader neutralizing `new Function` inside `@techstark/opencv-js`. | Intentional security hardening; keep. |
| A-09 | Pre-existing Test Failures | **Medium** | `tests/unit/chat/drawing-continuation.test.ts` (`later turn true`), `tests/unit/vision/benchmarks.test.ts` (`B-multistorey`) | 2 genuine pre-existing failures outside Phase 1–3A changes (see `STUDIO-QUALITY-BASELINE.md`). | Investigate and fix separately before live evaluation. |
| A-10 | Repo Hygiene | **Low** | `.worktrees/`, `studio-*-benchmark/`, `studio-*-test.json`, `debug.log` | Large untracked worktree/benchmark directories and root JSON dumps clutter the workspace and slow tooling. `debug.log` (55 KB) is already gitignored. | Archive or move benchmark outputs outside the repo root when ready. |
| A-11 | Dependency Vulnerabilities | **Info** | `package-lock.json` | `npm audit` reported **0 vulnerabilities** (0 info, 0 low, 0 moderate, 0 high, 0 critical). `npm ls --depth=0` exited `0`. | Clean. |
| A-12 | CI/CD | **Medium** | Root repo | No `.github/workflows/`, `vercel.json`, or `Dockerfile` present in the repository. | Add CI pipeline (`tsc --noEmit`, `lint`, `vitest`) before production rollout. |

## 4. Notable Verified Strengths

- Zero `any` annotations (`: any` / `as any`) across all 794 scanned files in `src/`.
- Zero `@ts-ignore`, `@ts-nocheck`, or `@ts-expect-error` directives in `src/`.
- Zero `console.log()` calls in `src/`.
- Zero `child_process` / `spawnSync` / `execSync` usage in `src/`.
- Zero `npm audit` vulnerabilities.
- Zero non-vendored runtime circular dependencies.
- `eslint-disable` count is 15 total (13 `@next/next/no-img-element`, 1 `react-hooks/set-state-in-effect`, 1 `react-hooks/exhaustive-deps`).
- All state-changing API routes enforce `isAllowedSameOrigin()` and auth checks (`currentUser()` / `requireUser()`).
- Workers (`still-grain.worker.ts`, `depth.worker.ts`) are dynamically referenced via `new Worker(new URL(..., import.meta.url))` and are **not** dead code.
