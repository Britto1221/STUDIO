# STUDIO — PHASE 2H.2 CANCELLATION VALIDATION REPORT

## 1. Cancellation Propagation Layers
- **Browser Abort:** `useSSE.ts` calls `sse.close()` and `POST /api/ask/[endpoint]/abort`.
- **Studio `AbortController`:** `active-generations.ts` tracks per-`(userId, conversationId, generationId)` controllers and aborts `generation.signal` (`phase2d1-hardening.test.ts`, `phase2d-upstream-lifecycle.test.ts`).
- **OpenRouter HTTP Request Abort:** `invokeOpenRouterChat()` passes `signal: opts.signal` to `fetch()` and `reader.cancel()` closes the client HTTP stream (`phase2h1-live-openrouter.test.ts` Test 1: `PHASE2H1_STREAM_CANCEL_MS=1217`). Note: client-side `fetch` abort terminates the TCP/HTTP stream immediately, while OpenRouter's upstream provider worker termination is governed by OpenRouter/upstream provider infrastructure.
- **No False Persistence:** Aborted streams skip `appendChatMessage(role: "assistant")` and `saveArtifact()`.
