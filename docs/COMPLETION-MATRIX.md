# Studio Authoritative Completion Matrix

Updated: 2026-12-06 (`poc/architectural-engine`).

This matrix replaces earlier estimated percentages with direct code, database, test, and browser verification evidence from the current repository.

## Classification Rules

- **Verified**: Implementation exists and has passed automated or end-to-end checks across its required acceptance scope.
- **Partially verified**: Implementation exists and passes unit/local/mocked/PGlite checks, while hosted infrastructure, live Gemini calls, real hardware devices, or full workflow breadth remain open.
- **Unverified / Blocked**: Depends on external authorization (paid Gemini evaluation, hosted Supabase project deployment/isolation test, or physical mobile/GPU hardware).
- **Deferred (Feature Lock)**: Jury presentation generation remains frozen until core architectural intelligence and visual quality pass live acceptance.

An area is never marked 100% until every applicable requirement in its acceptance scope passes verification.

## 15-Area Acceptance Matrix (Section 27)

| # | Core Area | Requirements | Verified | Partially Verified | Blocked / Unverified | Failed | Key Source Files | Primary Evidence | Remaining Gaps & Blockers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Engineering foundation | 12 | 11 | 0 | 1 (hosted DB/isolation) | 0 | `src/lib/gemini/chat-budget.ts`, `src/lib/gemini/pricing.ts`, `src/lib/gemini/provider.ts`, `src/lib/env.ts`, `src/app/api/account/export/route.ts`, `supabase/migrations/20261206000029_chat_dedup_cost_and_data_cleanup.sql` | PGlite RLS + FK + dedup + USD cost cap + full `delete_my_data()` suites (`tests/unit/db/*`), `provider.test.ts` (including 503 tool-turn retry), `budget.test.ts`, `account-export.test.ts` | Hosted Supabase migration deployment (`20261206000029`) and two-user hosted isolation (`E2E_LIVE_ISOLATION=1`) blocked until hosted env authorization. |
| 2 | General-purpose geometry engine | 10 | 8 | 2 | 0 | 0 | `src/lib/geometry/form-schema.ts`, `parametric-form.ts`, `ruled-surface.ts`, `loft-sections.ts`, `clip.ts`, `wall-path.ts`, `validate.ts`, `src/lib/vision/expr.ts`, `src/lib/vision/construction.ts` | Extrude, revolve, sweep, loft, spline/bezier/arc/ellipse curves, shell thickness, planar clipping, taper/twist, expr eval, GLB export (`tests/unit/geometry/*`, `tests/unit/vision/construction.test.ts`) | Bounded custom CSG/boolean cutaways outside host walls/openings & loft holes; organic freeform shell continuity across multi-bay roofs. |
| 3 | Monument integration | 8 | 6 | 2 | 0 | 0 | `src/lib/architecture/monuments.ts`, `monument-scene.ts`, `taj-dome*.ts`, `taj-minaret-canonical.ts`, `vendor/monuments/*`, `src/components/chat/monument-viewer.tsx` | 225-monument detail/budget audit tests, Taj dome/minaret source adaptation & GLB checks, 5 synthetic monument chat specs (`monument-chat.spec.ts`) | Source-shader web parity, direct part-parameter re-editing on source vendor builders beyond assembly scaling/placement, all-225 mobile WebGL check. |
| 4 | Architectural knowledge | 8 | 5 | 2 | 1 (live retrieval A/B) | 0 | `src/lib/architecture/knowledge.ts`, `reference-index.ts`, `precedents.ts`, `concepts/*.ts`, `docs/KNOWLEDGE-SOURCES.md`, `docs/KNOWLEDGE-COVERAGE.md` | 13-family retrieval + compact `typical:` default parameter digests (`knowledge.test.ts`, `contextual-knowledge.test.ts`, `knowledge-eval.test.ts`) | Live Gemini retrieval-on vs retrieval-off quality comparison (blocked on API authorization). |
| 5 | Universal reusable components | 10 | 8 | 2 | 0 | 0 | `src/lib/geometry/component-schema.ts`, `components.ts`, `facade.ts`, `form-stack.ts`, `rakuraku-*.ts`, `reference-scene.ts` | 23 parametric component families (`components.test.ts`: 86 tests) covering structure, envelopes, circulation, interiors, historical elements, and landscape | Dedicated functional fit-out coverage (auto-paired stair landings/handrails, specialist MEP clearances). |
| 6 | Missing-component generation | 7 | 5 | 1 | 1 (live reuse run) | 0 | `src/lib/vision/assembly-program.ts`, `construction-schema.ts`, `src/lib/vision/tools.ts`, `src/app/api/chat/route.ts` | Project-scoped `projectId` artifact filtering verified in `route-persistence.test.ts` + cross-session `inspect_reusable_assemblies(stage: true)`, `pipeline.test.ts` | Live Gemini multi-session generation & reuse across unseen briefs. |
| 7 | Architectural reasoning & orchestration | 8 | 4 | 2 | 2 (live synthesis A–J) | 0 | `src/lib/chat/orchestrator.ts`, `src/app/api/chat/route.ts`, `src/lib/vision/tools.ts`, `src/lib/vision/spatial-program.ts` | `orchestrator.test.ts` (21 tests including `AiError` recovery blocks), `route-persistence.test.ts` (17 tests), `spatial-fulfillment.test.ts` | Unseen complex multi-step reasoning depth; genuine multi-turn live AI evaluation. |
| 8 | Autonomous inspection & correction | 9 | 8 | 0 | 1 (live vision self-edit) | 0 | `src/lib/architecture/inspect.ts`, `assess.ts`, `src/lib/geometry/verify.ts`, `software-render.ts`, `src/lib/vision/tools.ts`, `src/lib/model/operations.ts` | 14 inspection categories in `inspectModel` including multi-storey vertical circulation, functional component/furniture clashes, and empty enclosed interiors (`inspect.test.ts`), multi-view PNG software capture (`software-render.test.ts`) | Live Gemini visual self-inspection & correction cycle. |
| 9 | Professional rendering | 9 | 6 | 2 | 1 (hardware WebGPU check) | 0 | `src/lib/geometry/lighting.ts`, `pbr.ts`, `presentation.ts`, `hdr-environment.ts`, `stage-scene.ts`, `still-scene.ts`, `src/features/vision/geometry3d/still-renderer.ts` | Lighting presets (`daylight`, `golden-hour`, `overcast`, `twilight`, `interior`, `studio`), `configure_render_settings` tool, shared `stageArchitectureScene`, `lighting-stage.test.ts` | Interactive ground/landscape context diversity; real GPU WebGPU path-traced still verification (`E2E_RENDER_STILL=1` skipped in SwiftShader env). |
| 10 | Rendering performance | 6 | 3 | 2 | 1 (physical phone HW) | 0 | `src/lib/geometry/stage-scene.ts`, `pbr.ts`, `src/components/chat/artifact-viewer.tsx`, `src/features/vision/geometry3d/geometry-studio.tsx` | Deferred post-paint PMREM/HDRI scheduling + module-level PBR `Uint8Array` cache; mobile Frame 1 `viewer.render` dropped to 333 ms (1,250 ms long task) vs 491–883 ms prior baseline | Deferred HDRI shader recompilation on CPU SwiftShader still hits 2,944–3,025 ms long task; real mobile hardware telemetry remains unmeasured. |
| 11 | Chat-first experience | 12 | 9 | 2 | 1 (live chat streaming) | 0 | `src/components/chat/chat-workspace.tsx`, `composer.tsx`, `message-list.tsx`, `welcome-screen.tsx`, `src/components/shell/command-palette.tsx`, `src/app/app/page.tsx` | `chat-persistence.spec.ts`, `chat-mobile.spec.ts`, global `conversations` search in `CommandPalette`, inline user message editing + resend, draft recovery, retry & `error_recovery` cards | Live token streaming UI vs single JSON response; active project badge/selector in new-chat header. |
| 12 | Mobile architectural interaction | 7 | 5 | 1 | 1 (physical device) | 0 | `src/components/chat/artifact-viewer.tsx`, `monument-viewer.tsx`, `src/components/chat/gen-ui/cards.tsx` | Desktop/tablet/mobile `chat-mobile.spec.ts` passing in 1-worker Playwright, responsive full-screen 3D dialog, snapshot attach, GLB download, lighting preset buttons | Physical phone touch/memory testing (emulated Pixel 7 only). |
| 13 | Independent architectural quality | 10 | 0 | 0 | 10 (live eval gated) | 0 | `tests/eval/vision-benchmark.test.ts`, `src/app/api/chat/route.ts`, `src/lib/vision/tools.ts` | Pipeline/unit plumbing passes locally; synthetic E2E passes with fixture routes | **Blocked**: 0 live Gemini-generated buildings evaluated across Categories 1–15 or Combined Workflows A–J until local gate completion + explicit spending authorization. |
| 14 | Automatic jury presentations | 8 | 3 | 2 | 3 (deferred per lock) | 0 | `src/features/vision/sheets/board.tsx`, `image-export.ts`, `pdf-export.ts`, `sheet-studio.tsx` | Manual/fixture A3 150/200/300 ppi PNG/PDF sheet export (`presentation-sheets.spec.ts`), `architecture-layout.spec.ts` model-to-sheet export | **Deferred under feature lock** until core runtime architecture passes live acceptance (38-template autonomous curator, vector PDF, chat sheet artifacts). |
| 15 | Security & deployment readiness | 10 | 7 | 2 | 1 (hosted prod smoke) | 0 | `src/lib/security/`, `src/lib/supabase/`, `src/proxy.ts`, `supabase/migrations/*.sql`, `tests/unit/db/rls.test.ts` | PGlite RLS, composite FKs, no service-role key, file-signature checks, SSRF/redirect guards, `public.spec.ts` | Hosted Supabase + Vercel deployment smoke test (`E2E_LIVE=1`, `E2E_LIVE_ISOLATION=1`). |

## Skipped Tests Classification (Zero Hidden Skips)

- **Unit & Database suite (`tests/unit/`)**: `0` skipped tests (`96` files, `944` tests passed in 1-worker mode; `0` failures).
- **E2E (`tests/e2e/`)**: Existing skips in Playwright are solely environment/viewport scope filters:
  - `architectural-construction.spec.ts`: desktop-only heavy fixture runs or `freeform`-only mobile filter; line 275 WebGPU still-render test gated on `E2E_RENDER_STILL=1` because headless Chromium uses SwiftShader software WebGL/WebGPU emulation.
  - `presentation-sheets.spec.ts` & `monument-chat.spec.ts`: desktop-only checks where file exports/print stylesheets do not vary by viewport, and synthetic account fixtures (`E2E_LIVE !== "1"`).
  - `live-isolation.spec.ts` & `studio.spec.ts`: gated on disposable hosted accounts (`E2E_LIVE_ISOLATION=1`, `E2E_TEST_EMAIL`) and `E2E_GEMINI=1`.
- **Eval (`tests/eval/vision-benchmark.test.ts`)**: gated on explicit `GEMINI_EVAL` mode.

## Phase 8 Live Evaluation Budget Proposal (Awaiting Explicit Authorization)

Per Section 17, before any paid Gemini call is executed:

- **Primary Architectural Model**: `gemini-2.5-pro` (for unseen multi-step briefs requiring spatial planning, custom DSL assembly writing, and multimodal visual critique); optional economical baseline comparison with `gemini-2.5-flash`.
- **Reference Pricing (`src/lib/gemini/pricing.ts`, thinking tokens billed at output rate)**:
  - `gemini-2.5-pro`: \$1.25 / 1M input tokens, \$10.00 / 1M output + thinking tokens.
  - `gemini-2.5-flash`: \$0.30 / 1M input tokens, \$2.50 / 1M output + thinking tokens.
- **Bounded Per-Workflow Execution Profile**:
  - `maxTurns`: `6` provider calls per architectural workflow turn (`chat` tool loop).
  - Tool call cap: `32` tool calls per loop (`generateWithTools`).
  - Typical estimated usage per 6-turn multimodal workflow (with 3-view `capture_model_viewpoints` inspection): ~25,000–45,000 input tokens, ~4,000–8,000 output tokens, ~6,000–12,000 thinking tokens -> estimated **\$0.15–\$0.26 per workflow on `gemini-2.5-pro`** (or **\$0.03–\$0.06 on `gemini-2.5-flash`**).
- **Recommended Safeguards**:
  - `AI_SESSION_REQUEST_LIMIT=12`, `AI_DAILY_REQUEST_LIMIT=40`
  - `AI_SESSION_COST_LIMIT_USD=0.60`, `AI_DAILY_COST_LIMIT_USD=5.00`
- **Proposed Initial Live Evaluation Batch (Requires Approval)**: 5 representative unseen briefs spanning Workflows A, D, E, F, G + Retrieval On/Off pair (estimated total budget **\$1.20–\$2.00 USD** on `gemini-2.5-pro` capped safely by `AI_DAILY_COST_LIMIT_USD=5.00`).

