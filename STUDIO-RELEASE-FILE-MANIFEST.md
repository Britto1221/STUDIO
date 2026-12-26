# Studio — Release File Manifest (Complete Classification)

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

> [!CAUTION]
> **NEVER run `git add .` or `git add -A`.** Stage only verified `INCLUDE` paths after owner authorization.

## 1. Classification Counts

- **INCLUDE (individual files):** `206` (covers all modified + untracked `src/`, `tests/`, `supabase/migrations/`, `.github/workflows/ci.yml`, `.env.example`, `package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.mjs`, `playwright.config.ts`)
- **EXCLUDE (individual non-release files + nested repos/configs/reports):** `51` individual entries + `2105` untracked files inside excluded archive/worktree/doc directories (`studio-autonomy-benchmark/`: 1873, `studio-quality-benchmark/`: 75, `studio-repair-experiments/`: 66, `studio-production-benchmark/`: 27, `.worktrees/`: 21, `.tools/`: 4, `docs/`: 39)
- **BLOCKED:** `0`

## 2. Excluded Archive & Nested Repository Directories

| Directory | Untracked Entries | Classification | Reason |
| --- | ---: | --- | --- |
| `studio-pascal/` | 1 (97 dirty inside nested repo) | **EXCLUDE** | Nested Git repo (`codex/studio`) — preserve untouched |
| `.worktrees/` | 21 (incl. 2 dirty nested repos) | **EXCLUDE** | Unregistered worktrees & logs — preserve untouched |
| `.tools/` | 4 | **EXCLUDE** | Local Bun binary |
| `studio-autonomy-benchmark/` | 1873 | **EXCLUDE** | Research & benchmark archive |
| `studio-quality-benchmark/` | 75 | **EXCLUDE** | Research & benchmark archive |
| `studio-repair-experiments/` | 66 | **EXCLUDE** | Research & benchmark archive |
| `studio-production-benchmark/` | 27 | **EXCLUDE** | Research & benchmark archive |
| `docs/` (untracked) | 39 | **EXCLUDE** | Validation screenshots & docs (non-runtime) |

## 3. Complete File-by-File Classification

| Path | Git Status | Classification | Feature / Dependency | Reason | Verification |
| --- | --- | --- | --- | --- | --- |
| `.env.example` | modified | **INCLUDE** | Environment Contract | Documents STUDIO_DESIGN_RECORD_HMAC_KEY, OpenAI Vision pricing, and gemini-4-hydrogen | Audited against src/lib/env.ts & design-record-store.ts |
| `docs/AI-CONTRACTS.md` | modified | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `docs/ARCHITECTURE.md` | modified | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `docs/COMPLETION-MATRIX.md` | modified | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `docs/DEPLOYMENT.md` | modified | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `docs/PROGRESS.md` | modified | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `docs/acceptance/2026-12-07/studio-execution-follow-up.md` | modified | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `eslint.config.mjs` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `package-lock.json` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `package.json` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `playwright.config.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/api/account/export/route.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/api/chat/route.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/api/conversations/route.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/api/vision/edit/route.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/api/vision/refine/route.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/api/vision/resolve/route.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/api/vision/verify/route.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/creations/[id]/sheet/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/creations/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/error.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/measure/[calculator]/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/measure/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/projects/[id]/feedback/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/projects/[id]/files/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/projects/[id]/notes/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/projects/[id]/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/projects/[id]/specifications/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/projects/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/references/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/settings/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/vision/[sessionId]/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/app/vision/page.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/app/globals.css` | modified | **INCLUDE** | Chat Progress Experience | Chat progress indicator, AbortController cancellation, and stationery UI | progress-indicator.test.tsx + Playwright |
| `src/app/layout.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/components/chat/artifact-viewer.tsx` | modified | **INCLUDE** | Chat Progress Experience | Chat progress indicator, AbortController cancellation, and stationery UI | progress-indicator.test.tsx + Playwright |
| `src/components/chat/chat-workspace.tsx` | modified | **INCLUDE** | Chat Progress Experience | Chat progress indicator, AbortController cancellation, and stationery UI | progress-indicator.test.tsx + Playwright |
| `src/components/chat/composer.tsx` | modified | **INCLUDE** | Chat Progress Experience | Chat progress indicator, AbortController cancellation, and stationery UI | progress-indicator.test.tsx + Playwright |
| `src/components/chat/gen-ui/cards.tsx` | modified | **INCLUDE** | Chat Progress Experience | Chat progress indicator, AbortController cancellation, and stationery UI | progress-indicator.test.tsx + Playwright |
| `src/components/chat/message-list.tsx` | modified | **INCLUDE** | Chat Progress Experience | Chat progress indicator, AbortController cancellation, and stationery UI | progress-indicator.test.tsx + Playwright |
| `src/components/chat/welcome-screen.tsx` | modified | **INCLUDE** | Chat Progress Experience | Chat progress indicator, AbortController cancellation, and stationery UI | progress-indicator.test.tsx + Playwright |
| `src/components/shell/app-shell.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/components/shell/command-palette.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/components/ui/field.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/auth/auth-frame.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/calculators/catalogue.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/calculators/forms.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/calculators/workbench.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/chat/store.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/actions.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/schemas.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/ui/feedback.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/ui/files.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/ui/notes.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/ui/project-card.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/ui/project-form.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/ui/specifications.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/projects/ui/tasks.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/settings/settings-forms.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/vision/export/model.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/vision/geometry3d/geometry-studio.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/vision/geometry3d/still-renderer.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/vision/sheets/image-export.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/vision/sheets/model-view.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/vision/sheets/vector-sketch.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/features/vision/studio.tsx` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/architecture/concepts/elements.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/architecture/concepts/principles.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/architecture/concepts/systems.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/architecture/inspect.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/calc/units.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/chat/calc-runner.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/chat/orchestrator.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/env.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/gemini/chat-budget.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/gemini/policy.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/gemini/pricing.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/gemini/prompts.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/gemini/provider.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/gemini/vision.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/geometry/building.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/camera-views.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/components.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/facade.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/form-schema.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/lighting.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/parametric-form.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/pbr.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/reference-scene.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/software-render.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/stage-scene.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/still-grain.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/still-render.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/still-scene.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/validate.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/model/correction.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/model/materials.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/model/operations.ts` | modified | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/security/file-signature.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/answers.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/assembly-program.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/construction-schema.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/construction.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/develop.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/pipeline.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/requests.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/schemas.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/spatial-program.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/tools.ts` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `tests/e2e/architectural-construction.spec.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/e2e/architecture-layout.spec.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/e2e/chat-mobile.spec.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/e2e/chat-persistence.spec.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/e2e/monument-chat.spec.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/e2e/public.spec.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/e2e/studio.spec.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/eval/studio-luna-single.test.ts` | modified | **EXCLUDE** | Non-release / archive | Opt-in VITEST_EVAL=1 harness (not executed by default CI vitest run) | Excluded from tsconfig/eslint/build |
| `tests/eval/support/luna-single-adapter.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/eval/support/luna-single-workflow.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/eval/support/luna-wire.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/fixtures/architecture/benchmarks.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/mock-supabase/server.mjs` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/architecture/inspect.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/budget.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/draft.test.tsx` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/exterior-acceptance-route.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/gen-ui.test.tsx` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/luna-single-adapter.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/orchestrator.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/db/account-export.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/db/chat-artifacts.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/geometry/facade.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/geometry/lighting-stage.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/geometry/software-render.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/geometry/still-render.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/model/correction.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/model/operations.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/vision/analyze-route.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/vision/answer-geometry.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/vision/multi-reference-route.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/vision/pipeline.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/vision/provider.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/visual/camera-views.test.ts` | modified | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tsconfig.json` | modified | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `.github/workflows/ci.yml` | untracked | **INCLUDE** | CI/CD | Read-only Node 24 CI workflow (npm ci, ls, tsc, lint, vitest, build) | YAML inspected; steps verified locally |
| `FLOOR-PLAN-VALIDATION-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-3D-GENERATION-BENCHMARK-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-3D-QUALITY-ENGINEERING-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-AGENT-IMPLEMENTATION-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-AGENT-SECURITY-ASSESSMENT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-BUDGET-ENFORCEMENT-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-CI-AND-TESTING-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-CLEANUP-CANDIDATES.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-DATABASE-SECURITY-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-FINAL-207-FILE-ALLOWLIST-REVIEW.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-FINAL-RELEASE-CANDIDATE-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-FINAL-RELEASE-GATE-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-FINAL-STABILITY-BASELINE.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-LIVE-AI-INTEGRATION-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-PHASE-4-IMPLEMENTATION-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-PLAYWRIGHT-E2E-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-PRODUCTION-READINESS-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-PRODUCTION-RECONCILIATION-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-QUALITY-BASELINE.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-RELEASE-AND-ROLLBACK-PLAN.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-RELEASE-FILE-MANIFEST.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-RELEASE-PACKAGE-AUDIT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-REPOSITORY-AUDIT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-REPOSITORY-CLEANUP-AND-CHAT-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-REPOSITORY-CLEANUP-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-SECURITY-AND-DATABASE-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-SECURITY-REMEDIATION-STATUS.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `STUDIO-SELECTIVE-STAGING-REPORT.md` | untracked | **EXCLUDE** | Non-release / archive | Audit/research report or documentation outside production runtime | Excluded from tsconfig/eslint/build |
| `playwright.phase4-1.config.ts` | untracked | **EXCLUDE** | Non-release / archive | Phase 4.1 local harness/concurrency script (non-production) | Excluded from tsconfig/eslint/build |
| `src/app/about/page.tsx` | untracked | **INCLUDE** | Public Routes & Health | Public legal/notice pages and no-store health endpoint | next build (27/27) + local HTTP 200 |
| `src/app/api/agent/coordinator/route.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/app/api/health/route.ts` | untracked | **INCLUDE** | Public Routes & Health | Public legal/notice pages and no-store health endpoint | next build (27/27) + local HTTP 200 |
| `src/app/privacy/page.tsx` | untracked | **INCLUDE** | Public Routes & Health | Public legal/notice pages and no-store health endpoint | next build (27/27) + local HTTP 200 |
| `src/app/terms/page.tsx` | untracked | **INCLUDE** | Public Routes & Health | Public legal/notice pages and no-store health endpoint | next build (27/27) + local HTTP 200 |
| `src/components/chat/progress-indicator.tsx` | untracked | **INCLUDE** | Chat Progress Experience | Chat progress indicator, AbortController cancellation, and stationery UI | progress-indicator.test.tsx + Playwright |
| `src/components/shell/mark.tsx` | untracked | **INCLUDE** | Chat & Shell UI | Untracked UI component imported by message-list.tsx, progress-indicator.tsx, welcome-screen.tsx | vitest + next build + Playwright |
| `src/features/vision/architectural-agent.tsx` | untracked | **INCLUDE** | Vision / Agent UI | Untracked Vision component imported by src/features/vision/studio.tsx | tsc + eslint + next build |
| `src/lib/agent/agent-service.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/budget-ledger.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/budget.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/coordinator.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/design-record-store.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/design-record.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/index.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/proposal-impact.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/provider-plan.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/quality-evaluation.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/studio-adapter.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/summary.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/tool-orchestrator.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/agent/untrusted.ts` | untracked | **INCLUDE** | AI Architectural Coordinator | Architectural coordinator, DesignRecord, $3.00 budget ledger, and quality evaluation | tests/unit/agent/* + tsc + next build |
| `src/lib/architecture/assemblies.ts` | untracked | **INCLUDE** | Canonical Architecture / Model Ops | Untracked assembly builder imported by src/lib/model/operations.ts | tsc + vitest + next build |
| `src/lib/chat/utf8.ts` | untracked | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/geometry/performance.ts` | untracked | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/geometry/scene-settings.ts` | untracked | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/model/protection.ts` | untracked | **INCLUDE** | 3D Quality Engineering | 4-tier geometry protection, PBR normalScale, grounded CPU render, and performance profiler | quality-engineering.test.ts + software-render.test.ts |
| `src/lib/security/origin.ts` | untracked | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/supabase/rpc.ts` | untracked | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/analysis-provider.ts` | untracked | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/gallery.ts` | untracked | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/openai-analysis.ts` | untracked | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/reference-coverage.ts` | untracked | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `src/lib/vision/reference-stages.ts` | untracked | **INCLUDE** | Studio Application | Core application source / test / build configuration required for verified build & regression | tsc + eslint + vitest + next build |
| `studio-luna-observatory-test.json` | untracked | **EXCLUDE** | Non-release / archive | Research/benchmark artifact archive | Excluded from tsconfig/eslint/build |
| `studio-luna-pavilion-test.json` | untracked | **EXCLUDE** | Non-release / archive | Research/benchmark artifact archive | Excluded from tsconfig/eslint/build |
| `studio-pascal/` | untracked | **EXCLUDE** | Non-release / archive | Nested Git repository with uncommitted work — preserve outside release | Excluded from tsconfig/eslint/build |
| `studio-sol-residential-assisted.json` | untracked | **EXCLUDE** | Non-release / archive | Research/benchmark artifact archive | Excluded from tsconfig/eslint/build |
| `studio-sol-residential-cost.json` | untracked | **EXCLUDE** | Non-release / archive | Research/benchmark artifact archive | Excluded from tsconfig/eslint/build |
| `studio-sol-residential-first-run-cost.json` | untracked | **EXCLUDE** | Non-release / archive | Research/benchmark artifact archive | Excluded from tsconfig/eslint/build |
| `studio-sol-residential-first-run.json` | untracked | **EXCLUDE** | Non-release / archive | Research/benchmark artifact archive | Excluded from tsconfig/eslint/build |
| `studio-sol-residential-views.json` | untracked | **EXCLUDE** | Non-release / archive | Research/benchmark artifact archive | Excluded from tsconfig/eslint/build |
| `studio-sol-residential.json` | untracked | **EXCLUDE** | Non-release / archive | Research/benchmark artifact archive | Excluded from tsconfig/eslint/build |
| `supabase/migrations/20261208000031_rpc_idempotency.sql` | untracked | **INCLUDE** | Database & Budget Security | Versioned DB migration for idempotency, design_records RLS, and $3.00 atomic budget RPC | 35/35 PGlite tests (remote DB unverified) |
| `supabase/migrations/20261209000032_design_records.sql` | untracked | **INCLUDE** | Database & Budget Security | Versioned DB migration for idempotency, design_records RLS, and $3.00 atomic budget RPC | 35/35 PGlite tests (remote DB unverified) |
| `supabase/migrations/20261209000033_agent_budget_ledger.sql` | untracked | **INCLUDE** | Database & Budget Security | Versioned DB migration for idempotency, design_records RLS, and $3.00 atomic budget RPC | 35/35 PGlite tests (remote DB unverified) |
| `supabase/migrations/20261209000034_agent_budget_authorize_lock.sql` | untracked | **INCLUDE** | Database & Budget Security | Versioned DB migration for idempotency, design_records RLS, and $3.00 atomic budget RPC | 35/35 PGlite tests (remote DB unverified) |
| `tests/e2e/chat-progress.spec.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/e2e/chat-shell.spec.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/e2e/workspace-journal.spec.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/eval/support/comparison-harness.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/fixtures/real-floor-plans/complex-house.jpg` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/fixtures/real-floor-plans/ramsey-house.gif` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/fixtures/real-floor-plans/ramsey-house.png` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/fixtures/real-floor-plans/residential-12x8.png` | untracked | **EXCLUDE** | Non-release / archive | Unknown-origin image fixture — preserved locally, excluded from distribution | Excluded from tsconfig/eslint/build |
| `tests/fixtures/real-floor-plans/synthetic-residential-12x8.png` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/fixtures/real-floor-plans/tower-house.jpg` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/fixtures/real-floor-plans/traces.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/phase4-1/agent-browser.spec.ts` | untracked | **EXCLUDE** | Non-release / archive | Phase 4.1 local harness/concurrency script (non-production) | Excluded from tsconfig/eslint/build |
| `tests/phase4-1/agent-e2e-server.mjs` | untracked | **EXCLUDE** | Non-release / archive | Phase 4.1 local harness/concurrency script (non-production) | Excluded from tsconfig/eslint/build |
| `tests/phase4-1/real-postgres-concurrency.py` | untracked | **EXCLUDE** | Non-release / archive | Phase 4.1 local harness/concurrency script (non-production) | Excluded from tsconfig/eslint/build |
| `tests/phase4-1/wsl-pg-start.sh` | untracked | **EXCLUDE** | Non-release / archive | Phase 4.1 local harness/concurrency script (non-production) | Excluded from tsconfig/eslint/build |
| `tests/unit/agent/budget.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/agent/coordinator.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/agent/design-record.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/agent/phase4-1-regressions.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/agent/phase4-adapter-coordinator.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/agent/phase4-policy.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/agent/phase4-store.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/agent/quality-evaluation.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/agent/tool-orchestrator.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/calc-runner-and-api.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/drawing-continuation.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/chat/progress-indicator.test.tsx` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/db/agent-persistence.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/geometry/capture-evidence.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/geometry/landscape-detail.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/geometry/quality-engineering.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/vision/openai-floor-plan.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/vision/real-floor-plans.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tests/unit/vision/reference-stages.test.ts` | untracked | **INCLUDE** | Test Suite | Automated unit, DB/PGlite, eval, fixture, or Playwright E2E coverage | vitest / playwright |
| `tsconfig.floor-plan-check.json` | untracked | **EXCLUDE** | Non-release / archive | Targeted local typecheck config | Excluded from tsconfig/eslint/build |
