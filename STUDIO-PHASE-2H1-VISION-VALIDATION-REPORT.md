# STUDIO — PHASE 2H.1 VISION VALIDATION REPORT

## 1. Live Multimodal Image Probe (`tests/unit/3d-engine/phase2h1-live-openrouter.test.ts` Test 4)
- **Model:** `nvidia/nemotron-3.5-super-vl:free`
- **Payload:** Text prompt + PNG `image_url` data URL.
- **Observed Result:** **HTTP `503`** (`414 ms`) — `{"error":{"message":"Provider returned error","code":503,"metadata":{"raw":"{\"error\":{\"message\":\"content safety screening is temporarily unavailable\"}}","provider_name":"Nvidia","is_byok":false}}}`.
- **Status:** **BLOCKED** by upstream NVIDIA content safety screening availability; offline deterministic Vision/critique unit tests continue to pass separately.
