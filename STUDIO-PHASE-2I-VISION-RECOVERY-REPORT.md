# STUDIO — PHASE 2I VISION RECOVERY REPORT

## 1. Verdict: **BLOCKED** (Upstream Provider Outage / Rate Limits)
- **Observed Free Image-Capable OpenRouter Models:**
  - `nvidia/nemotron-3.5-super-vl:free`: `HTTP 503` (`"content safety screening is temporarily unavailable"` from `Nvidia`).
  - `google/gemma-4-31b-it:free` & `google/gemma-4-26b-a4b-it:free`: `HTTP 429` (temporarily rate-limited upstream).
  - `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`: Timed out >30s.
- **Distinction:** Confirmed valid catalogue IDs via `/api/v1/models` and verified Studio does not fabricate measurements; failures are upstream provider `503`/`429`/timeout, not invalid IDs or Studio code defects.
