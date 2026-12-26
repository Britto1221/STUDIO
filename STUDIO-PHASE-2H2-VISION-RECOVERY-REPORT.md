# STUDIO — PHASE 2H.2 VISION RECOVERY REPORT

## 1. OpenRouter Free Image-Capable Model Probes
- Listed `:free` models with `image` input modality (`5` found): `nvidia/nemotron-3.5-super-vl:free`, `google/gemma-4-31b-it:free`, `google/gemma-4-26b-a4b-it:free`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`, `particle-ai/particle-1:free`.
- **Observed Live Results:**
  - `nvidia/nemotron-3.5-super-vl:free`: `HTTP 503` (`"content safety screening is temporarily unavailable"` from `Nvidia`).
  - `google/gemma-4-31b-it:free` & `google/gemma-4-26b-a4b-it:free`: `HTTP 429` (temporarily rate-limited upstream).
  - `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`: Timed out >30s without response.
- **Status:** **BLOCKED** by upstream free-tier provider availability; production defaults and registry untouched.
