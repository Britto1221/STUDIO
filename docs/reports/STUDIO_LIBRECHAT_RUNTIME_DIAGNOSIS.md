# Studio — LibreChat Runtime Loading & Live Chat Failure Investigation

Date: 2026-12-31  
Environment: Isolated local stack (`next dev --webpack -p 3000` + PGlite mock Supabase `:54329`, real OpenRouter free tier `$0`)  
Verdict: **CONDITIONAL PASS (2/3 root causes FIXED & verified; 1 SSE protocol adapter gap precisely isolated)**

---

## 1. Root-Cause Analysis (Evidence-Backed)

### Root Cause #1 — Missing SPA deep-link & health rewrites (**FIXED & VERIFIED**)
- **Symptom**: Direct navigation/reload on `/librechat-app/c/new` failed; `GET /librechat-app/health` returned `404`; cold dev compilation slowed sidebar `/api/projects` to `20.8s` (leaving Projects temporarily showing `Loading...`).
- **Fix**: Added `/librechat-app/health` → `/api/health` and `/librechat-app/c/:path*` → `/librechat-app/index.html` rewrites in `next.config.ts`.
- **Verified After**:
  - `GET /librechat-app/health` → **`200 OK`** (`{"ok":true,"service":"studio","configured":{"supabase":true,"ai":true}}`)
  - `GET /librechat-app/c/new` → **`200 OK`**
  - Projects sidebar renders **`No projects yet`** (`projectsLoaded: true`) — screenshot: `docs/reports/evidence/librechat-only-certification/02-librechat-desktop/verified-deeplink-and-projects.png`.

### Root Cause #2 — Missing `POST /api/librechat-fe/agents/chat/[endpoint]` route (**FIXED & VERIFIED**)
- **Symptom**: LibreChat v0.9.0 submits composer messages to **`POST /librechat-app/api/agents/chat/Studio`**, which returned **`404 text/html`** because only `/api/librechat-fe/ask/[endpoint]/route.ts` existed.
- **Fix**: Created `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` re-exporting Studio's existing `POST` handler from `@/app/api/librechat-fe/ask/[endpoint]/route` (routing composer submissions directly through Studio's authoritative auth, memory isolation, `handleLibreChatCompletions()`, `turn-executor.ts`, and provider routing).
- **Verified After**: **31/31** `/librechat-app/api/**` requests returned **`200 OK`**, including `POST /librechat-app/api/agents/chat/Studio` (`200 text/event-stream`). Real live OpenRouter chunks from `nvidia/nemotron-3-ultra-550b-a55b:free` arrived in Chromium!

### Root Cause #3 — SSE Wire Format Mismatch (**ISOLATED — NOT YET TRANSLATED**)
- **Symptom**: After `POST /librechat-app/api/agents/chat/Studio` returned `200 text/event-stream` with live OpenRouter chunks, LibreChat threw:
  `Cannot read properties of undefined (reading 'includes')`
  and rendered the raw OpenAI SSE payload (`data: {"id":"gen-...","object":"chat.completion.chunk",...,"model":"nvidia/nemotron-3-ultra-550b-a55b:free",...}`) in an error box instead of the rendered assistant message.
- **Exact Cause**: Studio's `/api/librechat-fe/ask/[endpoint]/route.ts` forwards **raw OpenAI `choices[].delta` SSE frames**, whereas LibreChat v0.9.0's `/api/agents/chat/[endpoint]` client expects **LibreChat's own SSE event schema** (`created` event with `conversation`/`message`, `on_message_delta` / `message` events with text content parts, and `final` event with `requestMessage` + `responseMessage`).
- **Next Fix**: Add a small SSE frame translator inside `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` that converts Studio's OpenAI SSE stream into LibreChat v0.9.0's `created` / `message` / `final` SSE frames without changing Studio's backend execution pipeline.

---

## 2. Files Changed

- `next.config.ts` — Added `/librechat-app/health` and `/librechat-app/c/:path*` rewrites.
- `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` — Added route forwarding LibreChat v0.9.0 composer POSTs to Studio's existing `ask/[endpoint]` pipeline.

---

## 3. Before / After Behaviour

| Check | Before | After |
|---|---|---|
| `GET /librechat-app/health` | `404` | **`200 OK`** |
| Direct `GET /librechat-app/c/new` | Failed (no rewrite) | **`200 OK`** |
| Sidebar Projects loading | Stuck / slow cold compile | **`No projects yet` (`projectsLoaded: true`)** |
| `POST /librechat-app/api/agents/chat/Studio` | **`404 text/html`** | **`200 text/event-stream` (live Nemotron 3 Ultra chunks)** |
| Rendered assistant reply | Not triggered | Blocked by OpenAI → LibreChat SSE wire format mismatch (Root Cause #3) |

---

## 4. Remaining Blockers

| Severity | Item |
|---|---|
| **P1** | Translate OpenAI SSE frames to LibreChat v0.9.0 `created`/`message`/`final` SSE events inside `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` so the live assistant response renders and persists cleanly. |
| **P1 (Hosted)** | Confirm staging target for `qrksfwhwrwfcmxjfakiu.supabase.co`, apply migration `20261231000045`, set `STUDIO_ADMIN_EMAIL`/`STUDIO_ADMIN_PASSWORD`, and run hosted E2E. |
