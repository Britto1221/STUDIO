# Studio — Final LibreChat SSE Parser Compatibility Fix

Date: 2027-01-01  
Provider / Model: OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free` (`$0` cost)  
Final Verdict: **CONDITIONAL PASS**

---

## 1. Exact `.includes()` Exception Root Cause (**FOUND & FIXED**)

Full stack trace captured live from Chromium:
```
TypeError: Cannot read properties of undefined (reading 'includes')
    at zV (http://localhost:3000/librechat-app/assets/ToolMermaidArtifact.DSM59zLo.js:414:5282)
    at isPinned (http://localhost:3000/librechat-app/assets/ToolMermaidArtifact.DSM59zLo.js:414:5605)
```

Exact minified source at `ToolMermaidArtifact.DSM59zLo.js` line `414`:
```js
var zV = (e, t) => e.getQueryData([W.activeJobs])?.activeJobIds.includes(t) === true;
```

- **Cause**: `GET /librechat-app/api/agents/chat/active` (`src/app/api/librechat-fe/agents/chat/active/route.ts`) returned `[]` (a bare array) instead of `{ activeJobIds: [] }`.
- **Fix**: Changed line 7 to `return NextResponse.json({ activeJobIds: [] });`.
- **Verified After**: **`pageErrors: []`** — the `.includes()` exception is **100% eliminated**!

---

## 2. Actual Captured SSE Wire Output (`POST /librechat-app/api/agents/chat/Studio`)

- Status: **`200 text/event-stream; charset=utf-8`**
- All **31/31** `/librechat-app/api/**` calls returned **`200 OK`**.
- Raw wire frames emitted by `src/features/librechat-integration/sse-adapter.ts`:
  ```
  event: message
  data: {"created":true,"message":{"messageId":"07e44178-...","conversationId":"0608a52e-...","parentMessageId":"00000000-...","text":"Say hi in 3 words.","isCreatedByUser":true,"sender":"User"}}

  event: message
  data: {"message":true,"messageId":"ca36c896-...","conversationId":"0608a52e-...","parentMessageId":"07e44178-...","text":"Hey there Top"}

  event: message
  data: {"message":true,"messageId":"ca36c896-...","conversationId":"0608a52e-...","parentMessageId":"07e44178-...","text":"Hey there Topper!"}

  event: message
  data: {"message":true,"messageId":"ca36c896-...","conversationId":"0608a52e-...","parentMessageId":"07e44178-...","text":"Hey there Topper! 👋"}

  event: message
  data: {"final":true,"conversation":{...},"requestMessage":{...},"responseMessage":{"text":"Hey there Topper! 👋","error":false,"unfinished":false,"content":[{"type":"text","text":"Hey there Topper! 👋"}]}}
  ```
- Conversations persisted in sidebar (`Chats → Today → Say hello in one short sentence as Studio.` & `Say hi in 3 words.`).

---

## 3. Files Modified

- `src/app/api/librechat-fe/agents/chat/active/route.ts` — Fixed response shape from `[]` to `{ activeJobIds: [] }`.
- `src/features/librechat-integration/sse-adapter.ts` — Incremental OpenAI → LibreChat v0.9.0 SSE translator (`created` → `message` → `final`).
- `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` — Route wrapper applying the SSE adapter.
- `tests/unit/librechat/sse-adapter.test.ts` — 4 focused unit tests.

---

## 4. Test & Verification Results

- **Vitest**: **`4/4` files, `14/14` tests passed** (SSE adapter, memory isolation, personality, prompt inspector).
- **ESLint**: **`0` errors**.
- **Live Browser `pageErrors`**: **`[]`** (zero exceptions!).
- **Persistence**: Both live conversations persisted in LibreChat's sidebar after reload (`reloaded-persisted-chat.png`).

---

## 5. Remaining Issue Before `PASS`

Although `pageErrors` is now `[]`, the raw SSE stream is 100% valid, and conversations persist in the sidebar, LibreChat's `POST` response UI still rendered the `Studio could not complete this request` error box showing the translated frames instead of a clean assistant bubble — **do not declare `PASS` until the final assistant bubble renders cleanly without the error wrapper**.
