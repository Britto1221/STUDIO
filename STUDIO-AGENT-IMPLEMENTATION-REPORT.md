# Studio AI Architectural Coordinator — Phase 1 & 2 Implementation Report

Date: 2026-12-22  
Reference Audit: [STUDIO-ARCHITECTURAL-AGENT-AUDIT.md](file:///c:/prompt-enhancer/docs/STUDIO-ARCHITECTURAL-AGENT-AUDIT.md)

## Executive Summary

Implemented the first controlled, modular version of Studio's persistent AI architectural coordinator across `src/lib/agent/*` without replacing the geometry engine, without introducing a parallel geometry representation, without changing production model/provider configuration, and without modifying existing uncommitted work in the repository.

All automated verification was performed offline using mocked adapters. **No paid API calls were executed, and the `$3.00` live session budget target has NOT been measured in production.**

## 1. Architecture Verification & Preservation

Before implementation, the existing source tree was inspected and the audit's findings were confirmed:

| Existing Module | Verified Path | Reused By New Coordinator? |
| --- | --- | --- |
| Vision provider selection | `src/lib/vision/analysis-provider.ts` | Yes (`visionAnalysisConfig`, `estimateVisionCost`) |
| OpenAI drawing interpretation | `src/lib/vision/openai-analysis.ts` | Preserved unchanged (single-call Responses API) |
| Gemini provider / tool loop | `src/lib/gemini/provider.ts`, `src/lib/env.ts` | Preserved unchanged (`PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen"`) |
| Pricing configuration | `src/lib/gemini/pricing.ts` | Yes (`pricingForModel`) |
| Sketch & building builders | `src/lib/vision/sketch-model.ts` (`buildSketchModel`), `src/lib/geometry/building.ts` (`buildingFromSketch`) | Preserved unchanged |
| Spatial Program | `src/lib/vision/spatial-program.ts` | Yes (`SpatialProgram` schema, fulfillment via `inspectModel`) |
| Construction Schema & Compiler | `src/lib/vision/construction-schema.ts`, `src/lib/vision/construction.ts` | Yes (`ConstructionPlan`, compiled via `execute_construction_program`) |
| Architectural Tool Registry | `src/lib/vision/tools.ts` | Yes (`chatToolDeclarations`, `executeArchitecturalToolAsync`, `inspectToolModel`, `ArchitecturalDraft`) |
| Canonical Model Operations | `src/lib/model/operations.ts`, `src/lib/model/canonical.ts` | Yes (`changedTargets`, `preserveConfirmed`) |
| Geometry Inspection | `src/lib/architecture/inspect.ts` | Yes (`InspectionReport`, `inspectModel`) |
| Software Renderer & Views | `src/lib/geometry/software-render.ts` | Yes (via `capture_model_viewpoints`) |
| Existing Persistence & Undo | `src/features/chat/store.ts`, `src/lib/chat/model-history.ts`, `src/features/vision/actions.ts` | Preserved unchanged; bridged via `designRecordToDraftPatch()` |

### Key Verified Discrepancies / Findings vs. Audit

1. **Product quotas were removed in active migrations:** `supabase/migrations/20261207000030_ai_usage_metering.sql` explicitly drops daily/period quotas ("Product usage does not impose period quotas"). Hard `$3.00` per-session budget enforcement therefore had to be added in `src/lib/agent/budget.ts` (and still needs atomic DB-level enforcement before live autonomous rollout).
2. **`acknowledge` stripping gap on `apply_targeted_correction`:** `src/app/api/chat/route.ts:384-391` strips `acknowledge` before dispatching, and Vision edit uses `sanitisePlan()`, but `src/lib/vision/tools.ts:1321` accepts `WireOperation` (which includes `acknowledge`). The new orchestrator strips `acknowledge` recursively on every untrusted model call.
3. **Model compilation revision numbering:** `compileConstruction()` returns a `Geometry` object with `revision: undefined` (interpreted as `0`), and `applyOperations()` increments `revision` to `1` on the first targeted edit.

## 2. Implemented Files

### New Production Modules (`src/lib/agent/`)
- [design-record.ts](file:///c:/prompt-enhancer/src/lib/agent/design-record.ts) — Versioned, integrity-sealed `DesignRecord` (schema v1) separating drawing observations from AI decisions, tracking requirements, questions, assumptions, spatial program, construction plan, operation history (`operationId`), revision checkpoints with undo/restore (`restoreDesignRevision`), categorized findings deduplicated by `(sceneRevision, signature)`, revision-tagged visual evidence, proposed corrections, modifications, and usage ledger. Includes `designRecordToDraftPatch()` compatibility bridge.
- [budget.ts](file:///c:/prompt-enhancer/src/lib/agent/budget.ts) — Hard `$3.00` per-session spending control (`DEFAULT_SESSION_BUDGET_USD = 3.0`, 3 sessions = `$9.00` within `$11.00` allowance). Pre-flight reservation includes input, image (`low: 258`, `high: 1290`), output, reasoning tokens (billed at output rate), and retries. Fails closed on `live_not_authorized`, `pricing_unknown`, `provider_mismatch`, `invalid_budget`, and `budget_exhausted`. Generates `CostReport` clearly distinguishing `mock_only`, `mixed`, and `live_measured`.
- [tool-orchestrator.ts](file:///c:/prompt-enhancer/src/lib/agent/tool-orchestrator.ts) — Stage-dependent dispatcher wrapping `chatToolDeclarations()` and `executeArchitecturalToolAsync()`. Enforces owner/project/conversation isolation, per-stage tool allow-lists, forbidden-tool checks, recursive `acknowledge` & prototype-key stripping, `operationId` replay suppression, read-only/monument protection, atomic rollback on failure, visual evidence capture tagging, and auto-inspection after geometry mutation.
- [coordinator.ts](file:///c:/prompt-enhancer/src/lib/agent/coordinator.ts) — Bounded Stages A–F coordinator (`understand` → `design` → `construct` → `inspect` → `critique` → `improve`). Persists accepted revisions before requesting further AI interpretation, enforces `maxCritiqueCycles = 2` (with explicit user-driven `authorizeAdditionalCycle()`), stops on missing material info / stalled defects / repeated tool failures / budget exhaustion / malformed model output / provider errors, and reclassifies unverified daylight/ventilation/structural/energy/code claims as `unverified_assumption`.
- [index.ts](file:///c:/prompt-enhancer/src/lib/agent/index.ts) — Module exports.

### New Tests (`tests/unit/agent/`)
- [design-record.test.ts](file:///c:/prompt-enhancer/tests/unit/agent/design-record.test.ts) (4 tests)
- [budget.test.ts](file:///c:/prompt-enhancer/tests/unit/agent/budget.test.ts) (5 tests)
- [tool-orchestrator.test.ts](file:///c:/prompt-enhancer/tests/unit/agent/tool-orchestrator.test.ts) (3 tests)
- [coordinator.test.ts](file:///c:/prompt-enhancer/tests/unit/agent/coordinator.test.ts) (6 tests)

### Documentation Deliverables
- [STUDIO-AGENT-IMPLEMENTATION-REPORT.md](file:///c:/prompt-enhancer/STUDIO-AGENT-IMPLEMENTATION-REPORT.md) (this file)
- [STUDIO-AGENT-SECURITY-ASSESSMENT.md](file:///c:/prompt-enhancer/STUDIO-AGENT-SECURITY-ASSESSMENT.md)
- [STUDIO-AGENT-DESIGN-RECORD.md](file:///c:/prompt-enhancer/docs/STUDIO-AGENT-DESIGN-RECORD.md)
- [STUDIO-AGENT-COORDINATOR.md](file:///c:/prompt-enhancer/docs/STUDIO-AGENT-COORDINATOR.md)

### Existing Files Modified
**None.** All existing routes, geometry modules, database migrations, UI components, and tests were left untouched to preserve full compatibility and avoid conflicting with existing uncommitted work.

## 3. Automated Test & Verification Report

All tests executed offline with mocked adapters (zero paid API calls):

| Suite | Result |
| --- | --- |
| `tests/unit/agent/design-record.test.ts` | **4 / 4 passed** |
| `tests/unit/agent/budget.test.ts` | **5 / 5 passed** |
| `tests/unit/agent/tool-orchestrator.test.ts` | **3 / 3 passed** |
| `tests/unit/agent/coordinator.test.ts` | **6 / 6 passed** |
| `tests/unit/chat/budget.test.ts` (regression) | **6 / 6 passed** |
| `tests/unit/chat/route-persistence.test.ts` (regression) | **19 / 19 passed** |
| `tests/unit/chat/orchestrator.test.ts` (regression) | **28 / 28 passed** |
| `tests/unit/vision/pipeline.test.ts` (regression) | **22 / 22 passed** |
| `tests/unit/vision/openai-floor-plan.test.ts` (regression) | **4 / 4 passed** |
| `tests/unit/model/operations.test.ts` (regression) | **35 / 35 passed** |
| `tests/unit/architecture/inspect.test.ts` (regression) | **7 / 7 passed** |
| `tests/unit/db/model-revisions.test.ts` (regression) | **7 / 7 passed** |
| `tests/unit/db/rls.test.ts` (regression) | **12 / 12 passed** |
| `npx eslint src/lib/agent/ tests/unit/agent/` | **0 errors, 0 warnings** |
| `npx tsc -p <scratch>/tsconfig.agent.json --noEmit` (all `src/lib/agent/**/*.ts` and `tests/unit/agent/**/*.ts`) | **0 errors (`EXIT_TSC=0`)** |
| Full-repo `npx tsc --noEmit` | Did not finish within memory/time limits in this workspace (default 2 GB heap OOM; 4 GB run timed out scanning `**/*.ts` across benchmark directories) — reported honestly, unrelated to new modules. |

### Real Defects Caught & Fixed During Testing
1. **Regex over-match blocking `execute_construction_program`:** `FORBIDDEN_TOOL_PATTERNS` initially matched substring `exec` inside `execute_construction_program`; tightened to segment-boundary matching `(?:^|[_-])(?:eval|exec|...)(?:$|[_-])`.
2. **Consecutive failure counter reset by read-only inspection:** In `coordinator.ts`, succeeding deterministic `inspect` calls between `improve` cycles reset `consecutiveFailures` to `0`, preventing `repeated_tool_failures` from firing; fixed so read-only `inspect` success no longer clears failure counts from mutating proposals.

## 4. API Cost Measurement Report (Baseline Status)

| Metric | Value | Classification |
| --- | --- | --- |
| Configured Chat model | `gemini-4-hydrogen` (`$1.50/1M` input, `$7.50/1M` output incl. thinking) | Verified in `src/lib/gemini/pricing.ts` & `src/lib/env.ts` |
| Configured Vision analysis provider | `openai` (default) — prices read strictly from server env vars | Verified in `src/lib/vision/analysis-provider.ts` |
| Target per-session cap | `$3.00` (`$9.00` across 3 sessions; `$2.00` reserve inside `$11.00`) | Enforced in `src/lib/agent/budget.ts` |
| Measured live session expenditure | **Not measured** (no authorized live calls executed) | Pending Phase 4 |
| Audit example (`$0.231`) | Planning illustration only — **not** verified production cost | Unverified |

## 5. Known Limitations & Remaining Work (Proposed Future Work — Not Implemented)

1. **HTTP route / UI integration:** `src/lib/agent/*` is intentionally decoupled from `src/app/api/chat/route.ts` and Studio UI until security follow-ups and live authorization are approved.
2. **Database-backed `DesignRecord` persistence & atomic USD ledger:** Needs a Supabase migration adding `design_records` (with RLS) and atomic Postgres-side `$3.00` session budget reservation so concurrent HTTP tabs cannot race.
3. **Live provider adapter wiring:** Concrete adapters connecting `CoordinatorModelAdapter` to existing `generateWithTools()` (Gemini) and `generateOpenAiAnalysis()` (OpenAI) are not wired yet — only offline/mocked tests were run.
4. **Software renderer visual critique fidelity:** Software previews cap at 60,000 triangles / 250 instances per mesh (`samplingNotice`). Visual appearance is never treated as proof of architectural correctness.
5. **Physical performance simulations:** Daylight, ventilation/airflow, structural load, and energy performance remain unverified until dedicated simulation/engineering tools are integrated.
6. **Authorized live evaluation:** Comparing the coordinator against existing Studio flows on identical fixtures (quality, latency, cost, tool acceptance rate) requires explicit user authorization for paid API calls.
