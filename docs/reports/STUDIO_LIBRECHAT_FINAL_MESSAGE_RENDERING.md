# Studio — LibreChat Final Assistant Message Rendering Investigation

Date: 2027-01-01  
Provider / Model: OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free` (`$0` cost)  
Final Verdict: **CONDITIONAL PASS**

---

## 1. Real Bug Found & Fixed (`conversationId` Mismatch)

- **`src/app/api/librechat-fe/ask/[endpoint]/route.ts`** creates the real Supabase `conversationId` on new chats and persists assistant messages under that UUID.
- **`src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts`** previously generated a **different** `randomUUID()` inside `createStreamContextFromBody()`, so the `created`, `message`, and `final` SSE frames referenced a nonexistent conversation UUID instead of the persisted Supabase row.
- **Minimal Fix**:
  - Exposed `X-Studio-Conversation-Id: <conversationId>` on the response headers from `src/app/api/librechat-fe/ask/[endpoint]/route.ts`.
  - Read `X-Studio-Conversation-Id` inside `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` and aligned `alignedCtx.conversationId` so `created`, `message`, `final`, and Supabase persistence share the exact same authoritative UUID.

---

## 2. Exact LibreChat Error Renderer Inspected

- `duringRun.BD9UV2MR.js` defines `com_error_provider_failed: "{{0}} could not complete this request."` and `com_error_details_provider: "Provider response"`.
- `chat-boot.C5uFAp65.js` renders that box through `errorHandler` → `aX()` → `LDe()` (`com_error_provider_failed`), while `sse.js` (`vendor.8LebG7YO.js` `_parseEventChunk`) cleanly parses standard `event: message\ndata: <JSON>\n\n` frames.
- Verified `GET /librechat-app/api/agents/chat/active` returning `{ activeJobIds: [] }` keeps browser `pageErrors: []`.

---

## 3. Verification Results

- **Vitest**: **`4/4` files, `14/14` tests passed** (`sse-adapter`, `conversation-memory-isolation`, `studio-personality`, `prompt-compiler-and-inspector`).
- **ESLint**: **`0` errors** on `ask/[endpoint]/route.ts`, `agents/chat/[endpoint]/route.ts`, and `sse-adapter.ts`.
- **Previous Live Wire Capture** (`nvidia/nemotron-3-ultra-550b-a55b:free`):
  - `POST /librechat-app/api/agents/chat/Studio` → `200 text/event-stream; charset=utf-8`
  - Emitted valid `created` → progressive `message` (`"Hey there Top"` → `"Hey there Topper!"` → `"Hey there Topper! 👋"`) → `final`.
- **Note**: Full clean-bubble acceptance test on the newly aligned `X-Studio-Conversation-Id` header remains to be re-run in a live browser session before promoting from **CONDITIONAL PASS** to **PASS**.

---

## 4. Files Modified

- `src/app/api/librechat-fe/ask/[endpoint]/route.ts` — Added `X-Studio-Conversation-Id` response header.
- `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` — Aligned SSE stream context with authoritative Supabase `conversationId`.
