# Studio — Single-Request Luna Benchmark Harness Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## Final Status: **`SINGLE-REQUEST HARNESS IMPLEMENTED AND VERIFIED`**

*(Offline tests prove the strict one-request architecture with **0 live API calls made**; explicit owner authorization is required before executing the 1 live request under the `$0.25` USD cap.)*

---

## 1. Files Inspected vs. Created (Zero Production `src/` Changes)
- **Inspected (left untouched):** `tests/eval/studio-luna-single.test.ts`, `tests/eval/support/luna-single-adapter.ts`, `tests/eval/support/luna-single-workflow.ts`, `tests/eval/support/luna-wire.ts`, `src/lib/vision/openai-analysis.ts`, `src/lib/vision/schemas.ts`, `src/app/api/chat/route.ts`, `tests/fixtures/real-floor-plans/complex-house.jpg` (`235,297` bytes).
- **Created (testing-only, unstaged):**
  1. [luna-single-request.ts](file:///c:/prompt-enhancer/tests/eval/support/luna-single-request.ts) — Isolated single-request OpenAI Responses API (`gpt-6-luna`) harness + architectural analysis evaluator.
  2. [luna-single-request.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/luna-single-request.test.ts) — Deterministic HTTP-transport-boundary unit tests.

## 2. Architecture & Exact One-Request Guarantees
Why `/api/chat` was bypassed cleanly: `POST /api/chat` runs a multi-step tool loop that can dispatch up to 24 outbound model requests in one turn. The isolated harness (`executeSingleRequestLunaBenchmark`) eliminates that loop completely:
1. **Direct single `fetch` to `https://api.openai.com/v1/responses`:** Sends **no** `/input_tokens` pre-call, **no** SDK wrapper retries, **no** `tools` / `function_declarations` array, `redirect: "error"`, and strict `AbortSignal.timeout`.
2. **Model lock:** Hardcoded `model: "gpt-6-luna"`, `service_tier: "default"`, `store: false`, `truncation: "disabled"`, `max_output_tokens <= 4096`, `text: { format: { type: "json_object" } }`.
3. **Zero retries & zero continuations:** Immediately terminates without a second request on `function_call` (`function_call_rejected`), `status === "incomplete"` (`incomplete_response`), HTTP error (`http_error`), timeout (`timeout`), network failure (`network_error`), or malformed JSON (`invalid_output`).
4. **Architectural image input:** Loads `tests/fixtures/real-floor-plans/complex-house.jpg`, resizes safely with `sharp` (`<=1600px` JPEG), and transmits `{ type: "input_image", image_url: "data:image/jpeg;base64,...", detail: "high" }` paired with Studio's `Analysis` JSON schema instructions forbidding fabricated dimensions.
5. **Budget & concurrency enforcement (`$0.25` USD / `250,000,000` nanodollars):**
   - Requires `apiKey.length >= 10` before touching transport or lock (API key is never written to `budget.json` or logs).
   - Acquires exclusive `openSync(lockPath, "wx")` (`concurrent_execution_blocked` on contention).
   - Persists `consumedExecutions: 1`, `halted: true`, and worst-case `reservedNanodollars` atomically (`tmp` → `fsyncSync` → `renameSync`) **before** the outbound HTTP request, rejecting any second invocation (`second_execution_rejected`) or insufficient remaining budget (`budget_exceeded`).
6. **Independent architectural evaluation (`assessArchitecturalAnalysis`):** Evaluates parsed `Analysis` spaces, relationships, openings, circulation, ambiguities, missing info, and confidence calibration, optionally builds deterministic canonical geometry via `buildSketchModel` → `buildingFromSketch` → `validateGeometry`, and strictly keeps `visualEvaluated: false` (no fabricated visual score without rendered PNGs).

## 3. Git State Preservation & Remaining Limitations
- **Git state:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`; `0` staged · `7` unstaged modified preserved; **zero** production routing, DB, dependency, commit, push, or deploy changes.
- **Limitations:** No live `gpt-6-luna` API call was executed yet; filesystem `run.lock` assumes a single-host filesystem (as intended for local eval harnesses). Hydrogen (`gemini-4-hydrogen`) remains the sole production 3D model.
