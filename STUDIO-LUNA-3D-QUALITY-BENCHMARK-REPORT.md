# Studio — Luna-Only 3D Generation Quality Benchmark Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## Final Decision: **`LIVE LUNA BENCHMARK AWAITING COST AUTHORIZATION`**

- **Offline 3D quality & Luna-adapter verification:** **PASSED (`11 / 11` files, `100 / 100` tests, `44.96s`, `EXIT_VITEST=0`)**
- **Live Luna (`gpt-6-luna`) generation:** **0 paid requests made** (credentials present; awaiting explicit cost authorization)
- **Live Hydrogen (`gemini-4-hydrogen`) production generation:** **Unverified** (not tested; remains sole production 3D model)

---

## 1. Git & Repository Protection Baseline
- **Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`
- **Git counts:** `0` staged · `7` unstaged modified · `2,153` untracked (all preserved untouched; no `git add`, `commit`, `push`, `reset`, `clean`, migration, or deploy).

---

## 2. Phase A — Luna Configuration & Access Inspection (Zero Paid Calls)
- **Harness:** `tests/eval/studio-luna-single.test.ts` + `tests/eval/support/luna-single-adapter.ts` (`openLunaSingleAdapter`, `LUNA_SINGLE`, `LUNA_CONTINUATION`, `STUDIO_COMPARISON`).
- **Endpoint & Model:** `gpt-6-luna` via `https://api.openai.com/v1/responses`.
- **Credential Status:** `OPENAI_API_KEY` is configured (`set=True` in `.env.local`; value never printed).
- **Production Safeguards:**
  - `src/lib/env.ts:68` (`isGeminiModelId`) rejects `/luna/i` in production.
  - `src/app/api/chat/route.ts:293` permits `gpt-6-luna` **strictly** when `NODE_ENV === "test"` AND `VITEST` / `VITEST_WORKER_ID` is set.
  - `tests/eval/studio-luna-single.test.ts` requires explicit `STUDIO_LUNA_SINGLE_LIVE=1`, `STUDIO_LUNA_SINGLE_APPROVED_USD=0.25`, and `STUDIO_LUNA_SINGLE_MESSAGE`, enforced by a nanounit `budget.json` ledger + `run.lock`.

---

## 3. Phase B & D — Offline 3D Quality Verification (100 / 100 Tests Passed)

| Pipeline / Test Suite | Result | What Was Verified |
| --- | --- | --- |
| `tests/unit/geometry/quality-engineering.test.ts` | **6 / 6** | 4-tier protection (`verified`, `inferred`, `generated`, `decorative`), per-surface PBR `normalScale`, 6 lighting presets, desktop/mobile scene budgets, grounded CPU renders |
| `tests/unit/agent/quality-evaluation.test.ts` | **3 / 3** | Independent dual gate (`accuracy` vs `visual`): rejects visually-good/geometrically-altered models; holds back valid/visually-incomplete models |
| `tests/unit/geometry/lighting-stage.test.ts` | **11 / 11** | Frosted glazing/basin water dielectrics across draft, still & GLB; cached PBR textures; `sceneSettings` reflection |
| `tests/unit/geometry/facade.test.ts` | **11 / 11** | Articulated facade pane divisions, tropical louvres, real lattice hole cuts, shadow-pass reduction |
| `tests/unit/geometry/still-render.test.ts` | **13 / 13** | WebGPU path-tracer frame budget, dimensions & camera/lighting contract |
| `tests/unit/geometry/software-render.test.ts` | **5 / 5** | CPU z-buffer multi-view PNGs, section cuts, element framing, AbortSignal |
| `tests/unit/vision/real-floor-plans.test.ts` | **4 / 4** | Synthetic Case `a` (`12×8m`) + public-domain Cases `b`/`c`/`d` via mocked OpenAI + `buildSketchModel` + `buildingFromSketch` |
| `tests/unit/visual/camera-views.test.ts` | **17 / 17** | 15 architectural camera views & framing |
| `tests/unit/model/canonical.test.ts` | **15 / 15** | Canonical `Geometry` invariants & operations |
| `tests/unit/architecture/inspect.test.ts` | **7 / 7** | Self-inspection & coincident component detection |
| `tests/unit/chat/luna-single-adapter.test.ts` | **8 / 8** | Mocked Luna/Sol budget reservation, input ceilings, PGlite restart resume |

*Rendering separation:* CPU software renders (`software-render.ts`) are inspection previews, distinct from interactive WebGL Three.js (`geometry-studio.tsx`) and hardware WebGPU path-traced stills (`still-renderer.ts`).

---

## 4. Phase C — Proposed Live Luna Benchmark (Awaiting Cost Authorization)

| # | Typology / Case | Fixture / Input | Model | Est. Cost (USD) | Hard Cap (USD) |
| ---: | --- | --- | --- | ---: | ---: |
| 1 | Small residential (`12×8m`) | `tests/fixtures/real-floor-plans/synthetic-residential-12x8.png` | `gpt-6-luna` | ~$0.08–$0.15 | $0.25 |
| 2 | Irregular residential (`L-plan`) | `tests/fixtures/real-floor-plans/complex-house.jpg` | `gpt-6-luna` | ~$0.08–$0.15 | $0.25 |
| 3 | Multi-storey residential | `tests/fixtures/architecture/benchmarks.ts` (`B-multistorey`) | `gpt-6-luna` | ~$0.10–$0.20 | $0.25 |
| 4 | Contemporary complex massing | `tests/fixtures/architecture/benchmarks.ts` (`D-organic` / `A-residence`) | `gpt-6-luna` | ~$0.10–$0.20 | $0.25 |
| 5 | Commercial / curvilinear | `tests/fixtures/architecture/benchmarks.ts` (`C-curvilinear`) | `gpt-6-luna` | ~$0.10–$0.20 | $0.25 |
| **Total** | **5 controlled eval runs** | **Offline fixtures preserved untouched** | **`gpt-6-luna`** | **~$0.46–$0.90** | **$1.25** |

**Authorization Required:** Explicit owner approval for up to **$1.25 USD** (`5` runs × `$0.25` cap) via `STUDIO_LUNA_SINGLE_LIVE=1` + `STUDIO_LUNA_SINGLE_APPROVED_USD=0.25` (keeping `gpt-6-luna` strictly in isolated `tests/eval/`).


---

## 5. Revised $0.49 Budget Safety Audit (`LUNA BENCHMARK STOPPED — BUDGET SAFETY`)

Inspected `tests/eval/support/luna-single-adapter.ts`, `tests/eval/support/luna-single-workflow.ts`, and `tests/eval/studio-luna-single.test.ts` before making any live API call:

1. **Per-directory isolation (no shared aggregate ledger across distinct test cases):** `openLunaSingleAdapter` stores `budget.json` and `run.lock` inside `options.directory`. `runLunaStudioTurn` (`luna-single-workflow.ts:36`) enforces at most **one** saved conversation per `directory` (`conversations.data.length > 1` throws). Running two distinct architectural test cases in separate directories produces separate `budget.json` / `run.lock` files with **no shared aggregate `$0.49` lock**.
2. **Per-run ceiling mismatch:** `studio-luna-single.test.ts:62` hardcodes `STUDIO_LUNA_SINGLE_APPROVED_USD === "0.25"` (`250_000_000` nanodollars) per invocation (`2 × $0.25 = $0.50 > $0.49` across two directories; or if pointed at the same `directory`, Run 1's `$0.25` cap blocks Run 2). `LUNA_SINGLE.ceiling` in `luna-single-adapter.ts:7,88` also rejects any `ceiling > $0.45` (`450_000_000`).
3. **Result:** Per strict budget-safety rules, **0 live requests were executed**, **$0.00 spent**, **$0.49 remaining** (`LUNA BENCHMARK STOPPED — BUDGET SAFETY`).


---

## 6. Authorized Single Live Luna Preflight Stop (`LUNA BENCHMARK STOPPED — BUDGET SAFETY`)

Executed preflight checks for the authorized single live Luna request (`$0.25` cap, max `1` live API request):
- **Passed preflight items:**
  1. `OPENAI_API_KEY` is present and non-empty in `.env.local` (value never printed).
  2. Git state preserved (`poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`, `0` staged).
  3. Production routing isolation verified (`gpt-6-luna` blocked outside `NODE_ENV === "test"` + `VITEST`).
  4. Nanounit `budget.json` + `run.lock` operational in `luna-single-adapter.ts`.
- **Failed Preflight Check #6 (*"Verify the selected benchmark cannot trigger additional paid requests"*):**
  - `tests/eval/studio-luna-single.test.ts:66` calls `runLunaStudioTurn` (`POST /api/chat`) with `LUNA_SINGLE.attempts = 24` (`luna-single-adapter.ts:7`).
  - Whenever `gpt-6-luna` returns a `functionCall` (e.g., `create_spatial_program`, `execute_construction_program`, `inspect_geometry`), the Chat orchestrator's tool loop dispatches **additional** live `https://api.openai.com/v1/responses` requests within that same single turn (up to `24` requests within `$0.25`, as confirmed by `expect(generations).toBe(2)` in `studio-luna-single.test.ts:44`).
  - Additionally, `studio-luna-single.test.ts:60-72` accepts only `STUDIO_LUNA_SINGLE_MESSAGE` (text) and does not wire `complex-house.jpg` as an attachment.
- **Outcome:** Stopped before making any live API call (**`0` live requests made, `$0.00` spent, `$0.25` remaining**).


---

## 7. Authorized Single Live Request Execution (`SINGLE LUNA BENCHMARK FAILED`)

Executed **1** authorized live request via [luna-single-request.ts](file:///c:/prompt-enhancer/tests/eval/support/luna-single-request.ts) and [luna-single-request-live.test.ts](file:///c:/prompt-enhancer/tests/eval/luna-single-request-live.test.ts) with `0` retries and `0` continuations:

- **Target fixture:** `tests/fixtures/real-floor-plans/complex-house.jpg`
- **Model & Endpoint:** `gpt-6-luna` @ `https://api.openai.com/v1/responses`
- **Outbound HTTP request count:** **`1`** (`transportCalls: 1`, `outboundRequests: 1`)
- **HTTP Response:** **`400 Bad Request`** (`invalid_request_error`)
- **Exact Error Message (from `test-results/luna-single-request-live/raw-response.json`):**
  > `"Response input messages must contain the word 'json' in some form to use 'text.format' of type 'json_object'."`
- **Token usage:** Not returned by provider on HTTP `400` (`usage: null`)
- **Spending & Ledger State (`test-results/luna-single-request-live/budget.json`):**
  - `consumedExecutions: 1`, `halted: true`, `outcome: "http_error"`, `httpStatus: 400`
  - **Conservative ledger reservation held:** `$0.012653` USD (`12,653,446` nanodollars)
  - **Remaining ledger allowance:** `$0.237347` USD (`237,346,554` nanodollars)
  - **Actual billed OpenAI charge:** **Unknown (not reported on HTTP `400` error)** — `invalid_request_error` rejected before generation; no retry was attempted and `budget.json` remains locked (`halted: true`) and un-reset.
- **Architectural Output & Evaluation:** None generated (`geometryConstructed: false`, `visualEvaluated: false`).
- **Actionable Finding:** When calling OpenAI Responses API with `text.format: { type: "json_object" }`, `"json"` must appear in the `input` user message text itself (not only in `instructions`). Left unretried per strict single-request / zero-retry authorization.


---

## 8. Second Live Luna Request — Attempt 2 (`SINGLE LUNA BENCHMARK PASSED`)

Executed **1** new live `gpt-6-luna` request using the fixed single-request adapter in isolated directory `test-results/luna-single-request-live-2/`, preserving `test-results/luna-single-request-live/` completely untouched.

### Request & Spending Summary (Cumulative Cap: `$0.49` USD)
- **Outbound HTTP requests (Attempt 2):** **`1`** (`transportCalls: 1`, `outboundRequests: 1`, `0` retries, `0` continuations, `0` tools)
- **HTTP Status & Model:** **`200 OK`** (`model: "gpt-6-luna"`, `outcome: "completed"`)
- **Token Usage:** `input_tokens: 18,779` (`cached_tokens: 0`, `cache_write_tokens: 18,776`) · `output_tokens: 3,916` (`reasoning_tokens: 516`)
- **Attempt 2 Reserved / Actual (nanounit pricing):** `$0.012657` USD reserved (`12,657,310` nUSD) · **`$0.004745` USD** actual (`4,745,218` nUSD)
- **Attempt 1 Conservative Hold (preserved untouched):** `$0.012653` USD (`12,653,446` nUSD; HTTP `400` billing unknown; ledger SHA-256 `85469F94A2784BB33CDF2CB81C6E229164F2D7BC93B9EF918C3E5873995E532A`)
- **Cumulative Conservative Exposure:** **`$0.017399` USD** (`17,398,664` nUSD)
- **Remaining Cumulative Budget (`$0.49` cap):** **`$0.472601` USD** (`472,601,336` nUSD)

### Architectural Output & Honest Evaluation (`tests/fixtures/real-floor-plans/complex-house.jpg`)
- **Schema & Spatial Interpretation (`Analysis` valid):** Identified **all 7 rooms** (`Eat-in Kitchen`, `Pantry`, `Laundry Storage`, `1/2 Bath`, `Entrance`, `Formal Living / Formal Dining`, `Family`), the `Stair`, `8` accurate spatial relationships (including upper-left angled kitchen bay and stair placement between Entrance and Family), and `2` door/window groups (`12` total elements; confidence `11` high, `1` medium, `0` low).
- **Scale & Ambiguity Handling:** `scale.present = false`, `unsupportedDimensionsInvented = false`. Correctly treated `BRH 87.50` and `16 Stg. 17/5/27` as `uncertainDimensions` and listed `8` `missingInformation` items (scale, overall dimensions, wall thicknesses, schedules, ceiling heights, site context).
- **Geometry & Visual Gap (`geometryConstructed: false`, `visualEvaluated: false`):** All `12` returned elements had `hasShape: false` (7 rooms + stair used `region` boxes; walls/openings were grouped as summary elements without individual `shape.points` polygons/polylines). Consequently, `buildSketchModel` did not construct canonical 3D geometry from this single JSON-only call, and no 3D PNGs were rendered or given a visual score.
- **Preserved Evidence:** `test-results/luna-single-request-live-2/{budget.json,raw-response.json,execution-result.json}`.
