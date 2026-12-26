# STUDIO — LIVE AI INTEGRATION REPORT (PHASES 4B, 4C, 4D)

Date: 2026-12-22
Status: integrated, typechecked, linted and tested offline/synthetic. No live paid provider call was made.

## 1. Integration overview

The existing modules (`design-record.ts`, `budget.ts`, `tool-orchestrator.ts`, `coordinator.ts`, `index.ts`) are reused. No parallel coordinator, geometry engine or persistence state system was introduced.

New server orchestration:

- `src/lib/agent/agent-service.ts` exposes `executeAgentAction` and `getAgentSummary`.
- `src/app/api/agent/coordinator/route.ts` exposes GET (verified owner summary) and POST (strict same-origin action).
- `src/lib/agent/provider-plan.ts` and `studio-adapter.ts` implement explicit provider boundaries with the existing provider modules.

Supported actions (all zod-validated server-side): `start`, `resume`, `answer`, `approve`, `reject`, `authorize_cycle`, `restore`.

- `start` requires explicit `authorizeLive: true`, AI consent (`profiles.ai_enabled` and `ai_consent_at`), an owned source drawing and a brief. It creates the DesignRecord (`vision-${sessionId}`), saves it, calls `authorize_agent_budget_session` ($3.00), marks live execution authorised, then runs the coordinator with drawing images.
- `resume` requires the current optimistic `expectedVersion`, checks consent and live authorisation, reconstructs context from verified record snapshots, and continues from the inferred stage. It refuses to resume while approval or blocking clarification is pending or an additional cycle is required.
- `answer` validates open questions, records user answers as decisions, and continues design when no blocking questions remain.
- `approve`/`reject` require a pending proposal and `approval_required` state. Approve dispatches the existing tool with `actor: "user"` and a deterministic operation ID, saves the accepted revision, then continues the bounded loop. `confirmOverride` is passed to `userConfirmedOverride` only from this explicit action.
- `authorize_cycle` grants one additional bounded cycle only when `max_critique_cycles_reached`.
- `restore` uses `restoreDesignRevision`; confirmed-element removals require a second explicit `confirmRemovals` request after the server returns the lost-element list.

Persistence callback: every coordinator save writes a new DesignRecord version with `expectedVersion` through the owner-checked RPC; on failure the run aborts and the last verified version is reloaded. The returned geometry is applied in the browser through `changeModel`, so the existing Vision session autosave (`state.geometry`) and project compatibility remain the single scene persistence path.

## 2. Production provider routing

| Stage | Condition | Provider / model | Pricing source |
| --- | --- | --- | --- |
| Understand | drawing images attached, `STUDIO_VISION_PROVIDER=openai` enabled | OpenAI Responses analysis (`OPENAI_VISION_MODEL`) via existing `generateOpenAiAnalysis` | `OPENAI_VISION_INPUT_USD_PER_MILLION` / `OUTPUT` |
| Understand | no images, or explicitly configured Gemini vision (`STUDIO_VISION_PROVIDER=gemini`) | `gemini-4-hydrogen` via `generateJson` | `src/lib/gemini/pricing.ts` ($1.50 in / $7.50 out incl. thinking per 1M) |
| Design | always | `gemini-4-hydrogen` | same |
| Critique | always (rendered view images are included) | `gemini-4-hydrogen` | same |

- Luna (`gpt-6-luna` / `luna`) is rejected outside the isolated test harness (`model_not_allowed`). It is not used in production.
- Unknown Gemini models are rejected; unknown pricing fails `pricing_unknown`.
- Missing provider configuration, disabled provider, missing key or missing OpenAI pricing fails closed (`provider_unavailable` / `pricing_unknown`). No automatic fallback to another provider exists.
- No external availability/pricing check was made in this run; verify identifiers, account access and current prices before the first authorised live call.

## 3. Coordinator changes

`src/lib/agent/coordinator.ts`:

- `resolveTarget(stage, imageCount)` hook on the adapter (falls back to adapter provider/model for mock adapters).
- Local budget reservation followed by `budgetLedger.reserve`; DB rejection stops before `adapter.generate`.
- Successful/failed/malformed calls settle locally and in the DB; unconfirmed settlement returns `budget_ledger_error`.
- Stage A passes `drawingImages`; observations are scanned for injection patterns and downgraded/logged if suspicious; assumptions and blocking questions preserved.
- Stage B prompt includes unresolved questions and untrusted-content rule; performance/compliance claims in concept/decision text become `unverified_assumption` notes.
- Stage D captures `front`, `rear`, `left`, `right`, `top`, `isometric` via `capture_model_viewpoints` in chunks of four; images and view names are sent to Stage E.
- Stage E prompt explicitly states `visualInspection.performed` true/false; `visual_preference` findings are recorded as `visual_observation` only when rendered images were actually inspected, otherwise `proposed`.
- Stage F adds a pending proposal and checks `classifyProposalImpact`/`canAutonomouslyApply`; significant/destructive changes stop with `approval_required` before any tool dispatch. Small bounded tweaks remain autonomous within the two-cycle limit.
- New stop reasons: `approval_required`, `proposal_rejected`, `budget_ledger_error`.

## 4. Real visual inspection (Phase 4C)

- Uses Studio's existing deterministic software renderer through `capture_model_viewpoints` (no new rendering engine).
- Six viewpoints per inspection: front, rear, left, right, top, isometric (tool max 4 views per call → 4 + 2).
- Rendered PNGs are passed to the Critique call; images are not stored as base64 in the DesignRecord, only view metadata and SHA-256 (`VisualEvidenceRecord`).
- The renderer cache and existing Three.js viewer / Pascal preview are unchanged.
- Test evidence: coordinator test captures 6 views, passes 6 images to Critique with `visualInspection.performed = true`, and records visual evidence at the current scene revision. A no-capture run confirms `performed = false`, no images, and visual-preference findings are not labelled `visual_observation`.

## 5. Architectural quality safeguards

- Coordinator prompts and design text checks prohibit presenting structural safety, building-code compliance, energy performance, daylight performance or ventilation performance without calculations; detected wording is logged as `unverified-performance` at note severity.
- Missing dimensions are handled through assumptions/questions rather than confirmed facts.
- Truthful reporting: no simulation or engineering calculation is implemented; UI states rendered previews are visual evidence only.
- Existing confirmation-preservation logic and safe restore remain in force.

## 6. Studio UI integration (Phase 4D)

`src/features/vision/architectural-agent.tsx` rendered inside `VisionStudio` (`src/features/vision/studio.tsx`) with server-loaded `AgentSummary` from `src/app/app/vision/[sessionId]/page.tsx`:

- Studio visual identity (`font-display`, existing `Button`, `Badge`, `Notice`, `Textarea`, line/surface/ink palette); no dashboard redesign.
- Start form: brief textarea (prefilled from session instruction), explicit live-session authorisation checkbox, $3.00 disclosure.
- Stage chips for Understand → Design → Construct → Inspect → Critique → Improve, current stage badge, spinner during requests, polling of persisted progress every 4 seconds during a run.
- Budget bar: authoritative database ledger totals when available (otherwise clearly labelled local view), spent/reserved/remaining of maximum.
- Clarification form for open questions; approval card with rationale, expected outcome, impact reasons, arguments preview, explicit override checkbox for confirmed architecture, approve/reject controls; resume and authorise-cycle buttons; stop explanation notices; assumptions labelled not confirmed; drawing observations; recent design decisions; inspection findings; revision history with restore buttons; inspected rendered views list; final model preview updated in the existing viewer via `onGeometry`.
- Live AI unavailable states are explained; in the synthetic test environment the panel renders in the unavailable state.

## 7. Verification evidence

- `npx tsc --noEmit` — exit 0.
- `npm run lint` — exit 0 (0 errors, 105 existing warnings).
- Focused agent/database tests — 8 files, 49 tests passed.
- Full `npm test` (two parallel runs) — Run 1: 1189/1192 passed (3 failures in two unrelated pre-existing load-sensitive files); Run 2: 1191/1192 passed (1 timeout in the same pre-existing `drawing-continuation` file). Both affected files passed when rerun alone (19/19; `test-results/phase-4/isolated-load-sensitive-tests.log`). No assertions weakened and no existing tests changed.
- Playwright synthetic suite: `E2E_REPORT_DIR=test-results/phase-4 npx playwright test` — exit 0; 120 tests: 75 passed, 45 skipped, 0 failed (desktop 36/4, tablet 19/21, mobile 20/20), fresh synthetic build, evidence in `test-results/phase-4/`. Live AI was disabled in synthetic mode, so the panel rendered its unavailable state.

## 8. Limitations

- No paid live coordinator session, no real drawing benchmark, no measured provider expenditure and no `STUDIO-ARCHITECTURAL-BENCHMARK-REPORT.md`. The live benchmark remains blocked on explicit user authorisation.
- Live drawing interpretation requires `STUDIO_DESIGN_RECORD_HMAC_KEY` plus both Gemini and OpenAI server configuration; none were exercised against real providers here.
- The UI polling uses the persisted summary; there is no token-by-token streaming.
- Prompt-injection scanning is advisory; deterministic boundaries remain authoritative.
- Provider model identifiers/pricing were not externally re-verified on 2026-12-22.
