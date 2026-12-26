# STUDIO — PHASE 2I PRODUCTION CHAT INTEGRATION REPORT

## 1. Verdict: **PASS** (with `nvidia/nemotron-3.5-super-vl:free` in real browser + isolated PGlite)
- **Integration Fix (`src/app/api/ask/[endpoint]/route.ts`):** Extended artifact persistence (`saveArtifact`) so **live OpenRouter** 3D/architectural responses (not only offline deterministic `studio-...` responses) persist real UUID `ArtifactRow`s in `public.artifacts` and append `[Open Artifact](/app/artifacts/<uuid>)`.
- **Verified Live Browser Flow (`tests/e2e/phase2i-live-chat-to-artifact.spec.ts`, `EXIT_PW=0`):**
  - Selected `Nemotron 3.5 Super VL` in upstream LibreChat `v0.7.7` (`/c/new`).
  - Submitted `"Create a contemporary two-storey villa with a flat roof and large glazing. Keep your reply under 4 sentences."`
  - Received genuine live OpenRouter SSE response (`test-results/phase2i/live-chat-v1.png`) obeying `CHAT_AGENT_SYSTEM` + persisted `Open Artifact` link.
