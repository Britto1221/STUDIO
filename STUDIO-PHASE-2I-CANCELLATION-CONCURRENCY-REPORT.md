# STUDIO — PHASE 2I CANCELLATION & CONCURRENCY REPORT

## 1. Verdict: **CONDITIONAL PASS**
- **Verified:** Browser `sse.close()` + `/abort` -> `active-generations.ts` (`(userId, conversationId, generationId)` scoped `AbortController`) -> `invokeOpenRouterChat()` `fetch(..., { signal })` + `reader.cancel()` (`phase2h1-live-openrouter.test.ts` Test 1: `1217 ms`, `phase2d1-hardening.test.ts`, `phase2d-upstream-lifecycle.test.ts`). Aborted streams do not persist false assistant messages or artifacts.
- **Distinction & Multi-Instance Limitation:** Closing the client HTTP stream terminates client/Studio streaming immediately; OpenRouter's internal provider worker termination is governed by OpenRouter. Across horizontally scaled Railway replicas without sticky sessions, in-memory `active-generations.ts` requires sticky routing or a Supabase Realtime/PostgreSQL abort signal.
