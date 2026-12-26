# Studio — Phase 2I: Vision Validation Report

## Live Multimodal Vision Result
- **Test Executed:** `STUDIO_LIVE_OPENROUTER=1 npx vitest run tests/unit/3d-engine/phase2h1-live-openrouter.test.ts` (Test 4)
- **Model:** `nvidia/nemotron-3.5-super-vl:free`
- **Observed Result:** **FAIL — HTTP 503** (`420ms`)
- **Provider Error:** `{"error":{"message":"Provider returned error","code":503,"metadata":{"raw":"{\"error\":{\"message\":\"content safety screening is temporarily unavailable\"}}","provider_name":"Nvidia","is_byok":false}}}`
- **Assessment:** Live Vision image input remains externally blocked by upstream Nvidia HTTP 503 content-safety screening unavailability. No mocked or fabricated Vision pass is claimed.
