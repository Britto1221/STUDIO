# Studio Live OpenRouter Validation

**Model Tested:** `nvidia/nemotron-3.5-super-vl:free` (via OpenRouter `/api/v1/chat/completions`)  
**Status:** **Verified live (partial external block on Vision HTTP 503 & 90s timeout on multi-turn test)**

## Evidence
1. **Streaming & Cancellation (`phase2h1-live-openrouter.test.ts` Test 1 — Verified live PASS, `1249ms`):**
   - `PHASE2H1_STREAM_CANCEL_MS=1241` via `handleLibreChatCompletions()`.
2. **Architectural Villa ScenePlan & Refinement (`phase2h1-live-openrouter.test.ts` Test 2 — Live output succeeded, Vitest timed out at `90000ms`):**
   - `PHASE2H1_VILLA_OK model=nvidia/nemotron-3.5-super-vl:free objects=4 assets=4 usage={"prompt_tokens":1923,"completion_tokens":3110,"total_tokens":5033,"cost":0}`
   - `PHASE2H1_REFINE_OK objects=4`
3. **Sports Coupe Vehicle ScenePlan (`phase2h1-live-openrouter.test.ts` Test 3 — Verified live PASS, `13504ms`):**
   - `PHASE2H1_VEHICLE_OK model=nvidia/nemotron-3.5-super-vl:free objects=1 assets=1`
4. **Multimodal Vision Input (`phase2h1-live-openrouter.test.ts` Test 4 — Blocked by external infrastructure):**
   - OpenRouter/NVIDIA returned HTTP `503`: `"content safety screening is temporarily unavailable"`.
5. **Browser End-to-End Live OpenRouter (`phase2i-live-validation.spec.ts` — Verified live PASS, `EXIT_PW_2I=0`):**
   - Live Villa + Sports Coupe generation, Chromium WebGL rendering, `v1 -> v2` revisioning, and browser Stop cancellation all passed.
