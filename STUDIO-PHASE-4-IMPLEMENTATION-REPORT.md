# STUDIO — PHASE 4 IMPLEMENTATION REPORT

Date: 2026-12-22
Scope completed: Phase 4A (database + security foundation), Phase 4B (live coordinator integration), Phase 4C (real visual inspection), Phase 4D (Studio UI integration), and automated verification (Phase 4F).
Not performed: Phase 4E paid live evaluation. No paid provider call was made. `STUDIO-ARCHITECTURAL-BENCHMARK-REPORT.md` was therefore not created.

## 1. Summary

Studio's existing AI architectural coordinator is now connected to the authenticated Vision workflow end to end:

- DesignRecords are persisted per owner with immutable version history, RLS, optimistic version checks, SHA-256 record digest and server-only HMAC-SHA256 integrity verification.
- A PostgreSQL ledger atomically reserves worst-case USD before every provider call, settles actual or conservative usage, and enforces a hard $3.00 per-session cap and three authorised live sessions per user ($9.00 envelope inside the $11.00 allowance).
- The coordinator is wired to Studio's existing tools, geometry engine, inspection, software renderer and canonical operations. No parallel geometry engine or agent framework was introduced.
- Drawing interpretation with images uses the existing OpenAI drawing-analysis integration when configured; Design and Critique reasoning use Gemini Hydrogen (`gemini-4-hydrogen`). Luna is test-only. Unknown pricing and missing configuration fail closed; there is no silent provider fallback.
- Visual inspection captures and sends six rendered viewpoints (`front`, `rear`, `left`, `right`, `top`, `isometric`) to Critique through the existing `capture_model_viewpoints` tool, in two bounded calls of up to four views.
- Significant or destructive proposals pause for explicit human approval. Accepted geometry is returned to the existing Three.js/Pascal viewer and saved through the existing Vision session autosave.
- The Studio Vision page shows one continuous AI architect panel: stage progress, decisions, assumptions (labelled not confirmed), clarification questions, approval requests, authoritative budget, failure explanations, findings, visual evidence and revision history with restore.

## 2. Files added

Database migrations:

- `supabase/migrations/20261209000032_design_records.sql`
- `supabase/migrations/20261209000033_agent_budget_ledger.sql`

Server agent modules:

- `src/lib/agent/untrusted.ts` — untrusted-content framing and prompt-injection pattern scan.
- `src/lib/agent/design-record-store.ts` — HMAC key handling, canonical HMAC-SHA256, stored-row verification, owner-scoped save/load/version/list.
- `src/lib/agent/budget-ledger.ts` — typed client for `authorize_agent_budget_session`, `reserve_agent_budget`, `settle_agent_budget`, budget summary, and coordinator hooks.
- `src/lib/agent/proposal-impact.ts` — approval classifier (`classifyProposalImpact`, `canAutonomouslyApply`).
- `src/lib/agent/provider-plan.ts` — pure per-stage provider/model/pricing routing with fail-closed checks.
- `src/lib/agent/studio-adapter.ts` — production adapter calling existing `generateJson` and `generateOpenAiAnalysis`.
- `src/lib/agent/summary.ts` — serialisable `AgentSummary` and plain-language stop explanations.
- `src/lib/agent/agent-service.ts` — authenticated server service for `start`, `resume`, `answer`, `approve`, `reject`, `authorize_cycle`, `restore`; zod action schema; owner-scoped loading; persistence callback.

API and UI:

- `src/app/api/agent/coordinator/route.ts` — GET summary and POST action route (strict same-origin, JSON content type, body limit, zod validation, auth, no-store).
- `src/features/vision/architectural-agent.tsx` — Studio visual-identity AI architect panel.

Tests added:

- `tests/unit/db/agent-persistence.test.ts` — real migrations on PGlite: RLS/ownership/versioning/direct-write denial and atomic budget ledger behaviour.
- `tests/unit/agent/phase4-policy.test.ts` — approval classifier, injection scanner, provider routing, strict origin, action schema, summary.
- `tests/unit/agent/phase4-store.test.ts` — HMAC/SHA integrity store and budget-ledger client mapping.
- `tests/unit/agent/phase4-adapter-coordinator.test.ts` — provider adapter boundaries and coordinator Phase 4 behaviours (ledger rejection, approval pause, six-view capture, no-visual claims, injection and performance safeguards).

## 3. Files modified

- `src/lib/agent/coordinator.ts` — per-stage target resolution; DB budget reserve/settle hooks before and after calls with `budget_ledger_error`; six-view chunked capture; explicit `visualInspection.performed` prompt context; injection scan on drawing observations; unverified performance claim findings in Design and Critique; approval gate before Improve dispatch; stop reasons `approval_required`, `proposal_rejected`, `budget_ledger_error`.
- `src/lib/agent/budget.ts` — records `maxRetries` on local reservations and clamps settled cost to the reservation ceiling so the DB `spent_usd <= reserved_usd` invariant holds.
- `src/lib/security/origin.ts` — added `isAllowedSameOriginStrict` (missing Origin rejected; cross-site fetch metadata rejected) without changing the existing helper.
- `src/features/vision/studio.tsx` — renders `ArchitecturalAgent` in the Vision conversation; passes `changeModel` as `onGeometry`.
- `src/app/app/vision/[sessionId]/page.tsx` — loads verified `AgentSummary` and agent availability/blocked reason for the owner.
- `.env.example` — documents `STUDIO_DESIGN_RECORD_HMAC_KEY`.

No existing `budget.ts` APIs were removed; existing coordinator/budget/orchestrator/design-record tests still pass.

## 4. Required environment configuration

- `STUDIO_DESIGN_RECORD_HMAC_KEY`: server-only secret, at least 32 characters. Without it, saving and loading DesignRecords fails closed and the API reports `integrity_key_missing`.
- Existing Gemini server configuration (`GEMINI_API_KEY`, `GEMINI_MODEL=gemini-4-hydrogen`).
- Existing OpenAI drawing-analysis configuration (`STUDIO_VISION_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_VISION_MODEL`, `OPENAI_VISION_INPUT_USD_PER_MILLION`, `OPENAI_VISION_OUTPUT_USD_PER_MILLION`).
- `NEXT_PUBLIC_APP_URL` set to the deployment origin for strict same-origin checks.

## 5. Coordinator workflow implementation

- Understand: sends uploaded source drawings (PNG/JPEG/WebP, validated against `AnalysisImage`) to the drawing interpreter; observations are recorded separately from design decisions with confidence and conflict status; blocking questions pause the run; injection-like drawing text is downgraded to low-confidence conflicting data and logged as a finding.
- Design: uses Studio's existing `SpatialProgram` and `ConstructionPlan` schemas through existing tools; records decisions with rationale and evidence; flags unverified performance/compliance wording as `unverified_assumption` findings.
- Construct: compiles through existing `execute_construction_program`; no geometry is invented as a confirmed fact; assumptions stay explicit.
- Inspect: runs deterministic geometry/spatial/dimension/validation tools, captures six rendered viewpoints, and records visual evidence with SHA-256 per image and revision.
- Critique: receives measured results, open findings, requirements and rendered images; the prompt states whether visual inspection actually occurred; generic praise and unsupported performance claims are not accepted as facts.
- Improve: applies only small non-destructive proposals autonomously; destructive, structural, confirmed-element, large or acknowledgement-requesting changes pause with `approval_required`; maximum two autonomous critique-and-repair cycles, with explicit `authorize_cycle` for more.
- Persistence: every accepted revision is saved before the next AI call; failure paths preserve the last accepted revision.

## 6. Verification evidence (this run)

- TypeScript: `NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit` — exit 0.
- ESLint: `npm run lint` — exit 0; 0 errors, 105 warnings (mostly existing vendored monument/rakuraku files).
- Focused Phase 4 suite: `npx vitest run tests/unit/agent tests/unit/db/agent-persistence.test.ts` — 8 files, 49 tests passed (includes all pre-existing agent tests).
- Full unit/integration suite: `npm test` was run twice under parallel load.
  - Run 1: 118 files, 1192 tests — 1189 passed, 3 failed in two unrelated pre-existing files: `tests/unit/chat/drawing-continuation.test.ts` (2 tests: local mock-Supabase sign-in/network error under load) and `tests/unit/vision/drawing-set.test.ts` (1 test timed out at 30 s).
  - Run 2: 1191 passed, 1 failed — `tests/unit/chat/drawing-continuation.test.ts` timed out at 30 s under load (it takes about 14–17 s per case alone). Log: `test-results/phase-4/unit-rerun.log`.
  - Isolated rerun of both affected files: 19/19 passed (`test-results/phase-4/isolated-load-sensitive-tests.log`). Both files are pre-existing and unrelated to Phase 4; they exceed their fixed 30 s timeout under full-suite CPU contention. No assertions were weakened and no test files were modified.
- Playwright 120-test synthetic suite: see section 7 and `test-results/phase-4/`.

## 7. Playwright synthetic suite result

- Command: `E2E_REPORT_DIR=test-results/phase-4 npx playwright test` (synthetic mode, single worker, fresh `.next-synthetic` production build compiled from current source; webserver reported `Synthetic Studio instance verified`).
- Result: **exit 0; 120 tests: 75 passed, 45 skipped, 0 failed** (flaky 0). Desktop 36 passed / 4 skipped; tablet 19 passed / 21 skipped; mobile 20 passed / 20 skipped. Duration 1,196,188 ms (about 19.9 minutes).
- Counts match the Phase 3C.1 baseline exactly; no baseline assertions were changed.
- Evidence preserved in `test-results/phase-4/run.log`, `report.json`, `html-report/` and `artifacts/`. The Phase 3C.1 baseline in `test-results/phase-3c1-baseline/` was not overwritten.
- In synthetic mode live AI is disabled, so the suite verifies the page with the AI architect panel in its unavailable state; it does not exercise live coordinator provider calls.

## 8. Limitations and items not done

- No paid live provider call, no live benchmark, no measured API spend, and no `STUDIO-ARCHITECTURAL-BENCHMARK-REPORT.md`.
- Provider availability and pricing were verified only in code/config (`src/lib/gemini/pricing.ts`, environment pricing); no external availability check was made in this run. Before an authorised live call, verify the provider model identifier, account availability and current prices.
- The default synthetic E2E environment has live AI disabled, so the Playwright suite validates page rendering with the agent panel in its unavailable state, not a live coordinator run.
- Prompt-injection detection is heuristic and advisory; deterministic tool stage allow-lists, acknowledgement stripping, schema validation, ownership checks, DB budget limits and human approval remain the hard boundaries.
- The new `agent-service.ts` action orchestration is covered indirectly by coordinator, store, schema and DB tests; no full browser-to-provider integration test was run without a live provider.
- Budget concurrency tests run on PGlite's single connection; the SQL uses transaction-scoped advisory locks and constraints designed for concurrent PostgreSQL connections, but a multi-connection Postgres stress test was not executed here.
