# STUDIO — LIBRECHAT PHASE 2D.2 LIVE INFERENCE REPORT

## 1. Credential & Provider Status
- `OPENROUTER_API_KEY`: **Not configured** (`OPENROUTER_ENV_PRESENT=False`).
- **Live provider tested:** **BLOCKED** — no live OpenRouter API request was executed or fabricated.
- **Live provider cancellation:** **BLOCKED** — upstream provider cancellation cannot be verified without live OpenRouter credentials; local Studio `AbortController` and SSE stream cancellation are unit-tested (`phase2d-upstream-lifecycle.test.ts`, `phase2d1-hardening.test.ts`).
