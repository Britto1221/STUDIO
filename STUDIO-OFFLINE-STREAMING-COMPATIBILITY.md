# STUDIO — OFFLINE STREAMING COMPATIBILITY

## Decision: **`GO`** (Offline SSE & JSON Contract Verified)
- `stream: false` returns OpenAI `chat.completion` JSON (`200`).
- `stream: true` returns `text/event-stream` with `chat.completion.chunk` and `data: [DONE]` (`offline-integration-audit.test.ts`).
