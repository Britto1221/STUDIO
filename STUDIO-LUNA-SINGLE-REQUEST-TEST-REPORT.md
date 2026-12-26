# Studio — Single-Request Luna Harness Test Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## Final Status: **`SINGLE-REQUEST HARNESS IMPLEMENTED AND VERIFIED`**

All tests used mocked HTTP transport (`vi.fn<HttpTransport>`) counting actual outbound HTTP calls at the `fetch` boundary. **Zero live API calls or paid credits were consumed.**

---

## 1. Test Cases & Verified Guarantees (`tests/unit/eval/luna-single-request.test.ts`)

| # | Test Case | Verified Behaviour | Outbound HTTP Count | Result |
| --- | --- | --- | ---: | --- |
| 1 | Happy path (`complex-house.jpg`) | Sends `model: "gpt-6-luna"`, `input_image` (`data:image/jpeg;base64,...`), `redirect: "error"`, `tools: undefined`; computes exact nanodollar cost (`942,700` nUSD = `$0.0009427`); builds geometry via `buildSketchModel` + `buildingFromSketch`; `visualEvaluated === false`; `budget.json` hides API key | `1` | **PASS** |
| 2 | Function-call response guard | Rejects `function_call` output (`function_call_rejected`) with zero follow-up requests | `1` | **PASS** |
| 3 | Incomplete response guard | Stops on `status: "incomplete"` (`incomplete_response`) with zero continuation requests | `1` | **PASS** |
| 4 | Timeout & network error guard | Does not retry on `AbortError` (`timeout`) or `TypeError` (`network_error`) | `1` each | **PASS** |
| 5 | Concurrency & second execution | Rejects concurrent run when `run.lock` exists (`concurrent_execution_blocked`); after 1 completed run, rejects 2nd run via persisted `budget.json` (`second_execution_rejected`) | `0` blocked / `1` first | **PASS** |
| 6 | Credential & budget guard | Rejects empty `apiKey` (`missing_credentials`) and insufficient ceiling (`budget_exceeded`) before transport | `0` | **PASS** |

## 2. Executed Commands (Current Task)

| Command | Outcome | Scope / Notes |
| --- | --- | --- |
| `npx vitest run tests/unit/eval/luna-single-request.test.ts` | **PASS (`6 / 6`, `EXIT_VITEST=0`, `4.66s`)** | Re-run after final edit (`ValidationReport` type alias cleanup) |
| `npx vitest run tests/unit/chat/luna-single-adapter.test.ts` | **PASS (`8 / 8`, `EXIT_VITEST=0`)** | Verified existing adapter tests remain intact |
| `npx tsc --noEmit` | **PASS (`EXIT_TSC=0`)** | Full repo TypeScript check after final edit |
| `npx eslint tests/eval/support/luna-single-request.ts tests/unit/eval/luna-single-request.test.ts` | **PASS (`EXIT_LINT=0`, `0` errors, `0` warnings)** | Clean after final edit |

## 3. Ready for Explicit Live Confirmation
To execute **1** live `gpt-6-luna` request against `tests/fixtures/real-floor-plans/complex-house.jpg` (max worst-case cap `$0.25` USD, `0` retries, `0` tool loops), explicit owner authorization for that live execution is required before running it.
