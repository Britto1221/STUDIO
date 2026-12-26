# STUDIO — PHASE 2H OPENROUTER LIVE INFERENCE REPORT

## 1. Status: **BLOCKED**
- **Preflight Check:** `OPENROUTER_API_KEY=False` (checked safely in environment and `.env.local`).
- **Registry State (`src/lib/openrouter/registry.ts`):** Display names `Luna 6`, `Sol 6.2`, `Sonnet 5.6`, `Opus 5.6`, and `Haiku 5.6` currently have `openrouterModelId: null` pending live `/api/v1/models` verification.
- **Setup Required:** Provision `OPENROUTER_API_KEY` via `.env.local` (local) and Railway environment variables (staging) without pasting secrets into source files or chat, then resolve `openrouterModelId` against `/api/v1/models` and execute live inference tests.
