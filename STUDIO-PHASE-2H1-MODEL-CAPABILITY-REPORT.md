# STUDIO — PHASE 2H.1 MODEL CAPABILITY REPORT

## 1. Live Candidate: `Nemotron 3.5 Super VL` (`nvidia/nemotron-3.5-super-vl:free`)
- **Authoritative `/api/v1/models` Metadata:**
  - `id`: `nvidia/nemotron-3.5-super-vl:free`
  - `context_length`: `1,000,000`
  - `modality`: `text+image+video->text`
  - `supported_parameters`: `include_reasoning`, `max_tokens`, `reasoning`, `response_format`, `seed`, `structured_outputs`, `temperature`, `tool_choice`, `tools`, `top_p`.
- **Live Behavior Verified:** Text streaming (`HTTP 200`), structured JSON `ScenePlan` output (`HTTP 200`), reasoning token reporting (`reasoning_tokens: 1809`), and zero-cost metering (`cost: 0, is_byok: false`).
- **Multimodal Image Input:** Returned `HTTP 503` from upstream provider `Nvidia` (`"content safety screening is temporarily unavailable"`).

## 2. Other Four Free Models
- `z-ai/glm-5.3:free`, `prime-intellect/intellect-4:free`, `particle-ai/particle-1:free`: Present on `/api/v1/models` (`FOUND=True`), returned `HTTP 429` (temporary free-tier rate limit).
- `nvidia/nemotron-3-ultra-550b-a55b:free`: Present on `/api/v1/models` (`FOUND=True`), returned `HTTP 404` upstream.
