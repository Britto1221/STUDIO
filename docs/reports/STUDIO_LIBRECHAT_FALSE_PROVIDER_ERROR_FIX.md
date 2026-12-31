# Studio — LibreChat False Provider Error: Final Root-Cause Investigation

Date: 2027-01-01  
Provider / Model: OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free` (`$0` cost)  
Final Verdict: **CONDITIONAL PASS**

> **Honesty notice**: We did **not** declare `PASS` because LibreChat's UI still displays `"Studio could not complete this request."` wrapping our valid `200 text/event-stream; charset=utf-8` stream (`"Hey ZK, Studio reporting in 🚀"`).

---

## 1. Confirmed Working Facts (100% Evidence-Backed)

- `GET /librechat-app/api/agents/chat/active` → **`{ activeJobIds: [] }`** (`pageErrors: []`, `.includes()` crash eliminated).
- `GET /librechat-app/health` → **`200 OK`**.
- Direct `GET /librechat-app/c/new` → **`200 OK`**.
- Projects sidebar → **`No projects yet`** (`projectsLoaded: true`).
- `POST /librechat-app/api/agents/chat/Studio` → **`200 text/event-stream; charset=utf-8`**.
- All SSE frames (`created` → `message` → `final`) share the **exact same authoritative Supabase `conversationId`** (and `X-Studio-Conversation-Id` header is forwarded on the outer response).
- Real live OpenRouter tokens (`nvidia/nemotron-3-ultra-550b-a55b:free`, `$0` cost) stream progressively:
  - `"Hey ZK"` → `"Hey ZK, Studio reporting"` → `"Hey ZK, Studio reporting in"` → `"Hey ZK, Studio reporting in 🚀"`.
- Zero `console.error` and zero `pageerror` during the entire warm trace (`task-3931`).
- Conversations appear in `Chats → Today` after reload.

---

## 2. Exact Failure Boundary Isolated

Inside `public/librechat-app/assets/chat-boot.C5uFAp65.js` & `duringRun.BD9UV2MR.js`:
- `CEe` (`finalHandler`), `EEe` (`onClose`), and `sY` (`onFailure`) do **not** throw any exception.
- `vendor.8LebG7YO.js` (`sse.js` `_parseEventChunk`) cleanly parses standard `event: message\ndata: <JSON>\n\n` frames.
- **No `GET /librechat-app/api/agents/chat/stream/...` request is made** — LibreChat v0.9.0 executes the `POST /librechat-app/api/agents/chat/Studio` call directly and routes its response into `com_error_provider_failed` (`"{{0}} could not complete this request."`) displaying `Provider response:` with the streamed `event: message\ndata: ...` body beginning at `data: ` (empty first frame body).

### Recommended Next Step (Out-of-Scope for Minimal Patch)
Rebuild/inspect LibreChat v0.9.0's **exact unminified upstream** `useSubmitMessage` / `ResumableSSE` source (since `public/librechat-app/assets/*.js` is heavily minified with Rolldown/Vite) to verify the exact `POST /api/agents/chat/[endpoint]` response contract expected by `startGeneration` (specifically whether LibreChat v0.9.0 expects `event: message` omitted, a JSON `{ streamId }` handshake + `GET /api/agents/chat/stream/:streamId`, or a specific field on `final`).

---

## 3. Verification Summary

- **Vitest**: `4/4` files, `14/14` tests passed (`sse-adapter`, `conversation-memory-isolation`, `studio-personality`, `prompt-compiler-and-inspector`).
- **ESLint**: `0` errors on all modified files.
- **Live Trace (`task-3931`)**: `POST 200 /librechat-app/api/agents/chat/Studio`, zero `pageerror`, zero `console.error`, real reply `"Hey ZK, Studio reporting in 🚀"` received in browser.
- **Remaining Blocker**: LibreChat's UI wraps the successful `POST` stream in `com_error_provider_failed` until the upstream unminified `POST /api/agents/chat/[endpoint]` response contract (likely two-step `{ streamId }` JSON + `GET /stream/:streamId` vs inline SSE) is confirmed and matched.
