# Studio — OpenAI Luna 6 Live 3D Generation Benchmark Report

**Date:** 2026-12-24  
**Model Identifier:** `gpt-6-luna`  
**Endpoint:** `https://api.openai.com/v1/responses`  
**Provider Isolation:** Claude remains Studio's configured production provider; Luna 6 was invoked in an isolated scratch probe only.

---

## 1. Recovery Request Results (Scenario 1: Luxury Modern Villa)
- **Configuration:** `model: "gpt-6-luna"`, `store: false`, `max_output_tokens: 6000`, `text: { format: { type: "json_object" } }`
- **HTTP Status:** `200 OK`
- **Status:** `completed` (`incomplete_details: null`)
- **Latency:** `3,757 ms`
- **Token Usage:** `input_tokens: 162`, `output_tokens: 496` (`reasoning_tokens: 84`), `total_tokens: 658`

### Validated `ScenePlan` Output
- **Title:** `Luxury Modern Villa with Landscaped Grounds` (`category: "residential-architecture"`)
- **Environment:** `golden-hour`, `#f0e6d8`, `groundPlane: true`
- **Camera:** `perspective`, `35 mm`
- **Objects (`4`):**
  1. `villa` (`canonical-architecture`, `24×9×16 m`)
  2. `pool` (`canonical-architecture`, `15×0.35×4 m`)
  3. `trees` (`glb-asset`, `12×8×10 m`)
  4. `garden` (`canonical-architecture`, `30×0.8×18 m`)

---

## 2. Six-Scenario Benchmark Status

| Scenario | Live Luna 6 Status | Notes |
|---|---|---|
| 1. Luxury modern villa | **COMPLETED (`ScenePlan` valid)** | `HTTP 200`, `658` tokens, `3,757 ms`. |
| 2–6. Interior, Sports car, City, Castle, Robot | **Stopped as instructed** | Stopped after Scenario 1 recovery test for owner review. |

---

## 3. Final Verdict
**CONDITIONAL PASS — PARTIAL LIVE VERIFICATION**
- **API Connectivity:** Verified (`HTTP 200`).
- **Structured `ScenePlan` Generation:** Verified (`STATUS=completed`, 4-object `ScenePlan` JSON).
- **Actual Geometry & Rendering:** Offline `assembleManifestFromPlan()` / `evaluateSceneQuality()` / `renderModelViews()` are verified separately on canonical `Geometry`; `glb-mesh` production rendering remains disabled (`RUNTIME_SUPPORTED_REPRESENTATIONS = ["canonical-geometry"]`).
