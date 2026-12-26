# STUDIO — LIBRECHAT PHASE 1.1 ENDPOINT COMPATIBILITY

- **Endpoint:** `POST /api/librechat/v1/chat/completions`
- **Non-Streaming (`stream: false`):** Returns OpenAI `chat.completion` JSON with `[Open Artifact](/app/artifacts/...)`.
- **Streaming (`stream: true`):** Returns `text/event-stream` SSE with `chat.completion.chunk` and `data: [DONE]`.
- **Verified Offline:** `tests/unit/3d-engine/librechat-endpoint-security.test.ts` passed.
