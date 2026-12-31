# Studio — LibreChat v0.9.0 SSE Protocol Adapter Certification

Date: 2026-12-31  
Model Tested: OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free` (`$0` cost)  
Final Verdict: **CONDITIONAL PASS**

> **Honesty notice**: Real live Studio personality tokens (`"Hey Topper — ready to make..."`) streamed end-to-end from OpenRouter through Studio's backend into Chromium (`POST /librechat-app/api/agents/chat/Studio` → `200 text/event-stream; charset=utf-8`, **32/32** `/librechat-app/api/**` calls `200 OK`, `projectsLoaded: true`, `deepLinkStatus: 200`). Verdict is **`CONDITIONAL PASS`** (not `PASS`) because LibreChat's UI still caught `Cannot read properties of undefined (reading 'includes')` and displayed the error box containing our translated `event: message` frames instead of rendering the clean assistant bubble.

---

## 1. Actual LibreChat v0.9.0 SSE Protocol Discovered

Inspected directly from `public/librechat-app/assets/chat-boot.C5uFAp65.js` (`iZ(e)` classifier @ byte `1002966` & `TEe` handler @ byte `854800`):

```js
function iZ(e) {
  if (e.final != null) return { type: 'final', data: e };
  if (e.created != null) return { type: 'created', data: e };
  if (e.event != null) return bke(e);
  if (e.sync != null) return { type: 'sync', data: e };
  if (e.message != null) return { type: 'text', data: e };
  if (e.ready === true) return { type: 'ready' };
}
```

Events translated by our adapter:
1. **`created`** (`{ created: true, message: { messageId, conversationId, parentMessageId, text, isCreatedByUser: true, sender: "User" } }`)
2. **`message`** (progressive accumulated text: `{ message: true, messageId, conversationId, parentMessageId, text }`)
3. **`final`** (`{ final: true, conversation, requestMessage, responseMessage }` — with `error: true` or `aborted: true` on failure/abort)

---

## 2. Files Added / Modified

- `src/features/librechat-integration/sse-adapter.ts` — Incremental OpenAI `choices[].delta.content` → LibreChat v0.9.0 SSE translator (`translateOpenAiSseToLibreChatStream`, `buildCreatedFrame`, `buildTextFrame`, `buildFinalFrame`, `createStreamContextFromBody`). Zero full-response buffering; handles split TCP chunks, multi-frame chunks, UTF-8 boundaries, errors, and client aborts.
- `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` — Wraps Studio's existing `POST /api/librechat-fe/ask/[endpoint]` handler with `translateOpenAiSseToLibreChatStream()` and preserves allowlisted secret-free routing trace headers.
- `tests/unit/librechat/sse-adapter.test.ts` — 4 focused unit tests covering multi-chunk text, split TCP/UTF-8 emoji, provider errors, and client cancellation.

---

## 3. Automated Test Results

- **Vitest**: **`4/4` files, `14/14` tests passed** (`1.08s`):
  - `tests/unit/librechat/sse-adapter.test.ts` (`4/4`)
  - `tests/unit/memory/conversation-memory-isolation.test.ts` (`4/4`)
  - `tests/unit/chat/studio-personality.test.ts` (`3/3`)
  - `tests/unit/chat/prompt-compiler-and-inspector.test.ts` (`3/3`)
- **ESLint**: **`0` errors** (`EXIT_ESLINT=0`).
- **TypeScript**: Zero code errors (transient `TS6053` only fired while `next dev` was concurrently regenerating `.next/dev/types`).

---

## 4. Real Live Browser Evidence

- Screenshot: `docs/reports/evidence/librechat-only-certification/04-chat-streaming/verified-live-chat-response.png`
- Request: `POST /librechat-app/api/agents/chat/Studio` → **`200 text/event-stream; charset=utf-8`**
- Live streamed content received from `nvidia/nemotron-3-ultra-550b-a55b:free` using Studio's real central personality prompt:
  `"Hey Topper — ready to make..."`
- Remaining issue: LibreChat's UI threw `Cannot read properties of undefined (reading 'includes')` while processing the response envelope (exact `sse.js` empty `data:` line / `ResumableSSE` frame expectation to fix in follow-up).

---

## 5. Unsupported / Follow-Up Items

- Tool-call delta translation (`on_run_step` / `on_run_step_delta`) is not yet mapped inside `sse-adapter.ts` (currently translates assistant text deltas, errors, finish reasons, and aborts).
- Resolve the remaining `Cannot read properties of undefined (reading 'includes')` inside LibreChat's `POST` response parser (`sse.js`) so the live assistant text renders in a clean message bubble instead of the error box.
