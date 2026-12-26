# Studio — Phase 2I: Live AI-to-3D Report

## Live Provider Execution Summary
- **Provider:** OpenRouter (`OPENROUTER_API_KEY` loaded server-side from `.env.local`)
- **Model:** `Nemotron 3.5 Super VL` (`nvidia/nemotron-3.5-super-vl:free`)
- **Live Test Suite (`STUDIO_LIVE_OPENROUTER=1 npx vitest run tests/unit/3d-engine/phase2h1-live-openrouter.test.ts`):**
  - Test 1 (Live streaming + cancellation): **PASS** (`1440ms`, `PHASE2H1_STREAM_CANCEL_MS=1429`)
  - Test 2 (Live Architectural Villa `ScenePlan` + `SceneManifest` + Refinement): **PASS** (`60511ms`, `objects=3 assets=3`, `prompt_tokens: 1923, completion_tokens: 1898, total_tokens: 3821, cost: 0`)
  - Test 3 (Live Sports Coupe `ScenePlan` + `SceneManifest`): **PASS** (`9830ms`, `objects=1 assets=1`)
  - Test 4 (Live Multimodal Vision image input): **FAIL — HTTP 503** (`420ms`, upstream Nvidia `"content safety screening is temporarily unavailable"`)
- **Browser WebGL E2E (`tests/e2e/phase2i-live-validation.spec.ts`):** **PASS** (`EXIT_PW=0`, `1 passed (2.6m)`)
