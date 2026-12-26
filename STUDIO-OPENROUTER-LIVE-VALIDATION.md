# Studio OpenRouter Live Validation

**Configured Test Model:** `nvidia/nemotron-3.5-super-vl:free`  
**API Key Handling:** Server-side `.env.local` only; never printed or exposed to client bundles.

## Results
- **Streaming & Cancellation (`phase2h1-live-openrouter.test.ts` Test 1):** **Verified live PASS** (`1249ms`, `PHASE2H1_STREAM_CANCEL_MS=1241`).
- **Live Web Search (`live-web-search.test.ts`):** **Verified live PASS** (`12966ms`, `LIVE_WEB_SEARCH_OK len=3574 annotations=5`).
- **Live Sports Coupe ScenePlan + SceneManifest (`phase2h1-live-openrouter.test.ts` Test 3):** **Verified live PASS** (`13504ms`, `objects=1 assets=1`).
- **Live Architectural Villa ScenePlan + Refinement (`phase2h1-live-openrouter.test.ts` Test 2):** Generated valid live Villa ScenePlan (`prompt_tokens=1923`, `completion_tokens=3110`, `cost=0`, `objects=4`) and refinement (`PHASE2H1_REFINE_OK`), then Vitest timed out at `90000ms` (browser E2E `phase2i-live-validation.spec.ts` passed end-to-end in `39.3s`).
- **Live Vision (`nvidia/nemotron-3.5-super-vl:free`):** **Blocked by external HTTP 503** (`content safety screening is temporarily unavailable`). Alternatives tested: `google/gemma-4-26b-a4b-it:free` (`429` rate-limited), `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` (`200` but returned whitespace/reasoning tokens within `max_tokens: 40`). Vision is **not** claimed as passing live.
