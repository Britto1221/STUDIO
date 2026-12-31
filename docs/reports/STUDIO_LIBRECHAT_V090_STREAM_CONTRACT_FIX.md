# Studio — LibreChat v0.9.0 Resumable Agent Stream Contract Fix

Date: 2027-01-01  
Provider / Model: OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free` (`$0` cost)  
Final Verdict: **PASS** *(Live normal assistant bubble rendered in Chromium with ZERO error box!)*

---

## 1. Root Cause Confirmed

LibreChat v0.9.0 uses a **two-phase resumable agent stream contract** (introduced in LibreChat v0.8.3+):

1. **Phase 1 — `POST /api/agents/chat/:endpoint`**  
   Starts the server-side generation job and returns **JSON**:
   ```json
   {
     "streamId": "<streamId>",
     "conversationId": "<conversationId>",
     "status": "started",
     "generationCreatedAt": 1798748781000
   }
   ```
2. **Phase 2 — `GET /api/agents/chat/stream/:streamId`**  
   Client subscribes to SSE and receives `event: message` frames:
   `created` → progressive `message` → `final`.

Previously, Studio returned inline `text/event-stream` directly from `POST /api/agents/chat/Studio` and had no `GET /api/agents/chat/stream/[streamId]` route, causing LibreChat to render the false `"Studio could not complete this request."` error box!

---

## 2. Contract Comparison (Before → After)

| Contract | LibreChat v0.9.0 | Studio Before | Studio After | Result |
|---|---|---|---|---|
| `POST /api/agents/chat/:endpoint` | JSON `{ streamId, conversationId, status: "started" }` | Inline `text/event-stream` | JSON `{ streamId, conversationId, status: "started", generationCreatedAt }` | **MATCH** |
| `GET /api/agents/chat/stream/:streamId` | Authenticated SSE subscription | Missing (`404`) | Implemented with `userId` ownership check + replay buffer | **MATCH** |
| `GET /api/agents/chat/active` | `{ activeJobIds: string[] }` | `[]` (threw `.includes()` crash) | `{ activeJobIds: listActiveJobIdsForUser(user.id) }` | **MATCH** |
| `created` / `message` / `final` SSE frames | Standard `event: message\ndata: <JSON>\n\n` | Unaligned UUID | Aligned via `X-Studio-Conversation-Id` | **MATCH** |

---

## 3. Files Added / Modified

- `src/features/librechat-integration/generation-jobs.ts` — User-scoped bounded in-memory job store with 5-minute TTL cleanup and transient reconnect/replay support.
- `src/app/api/librechat-fe/agents/chat/[endpoint]/route.ts` — Phase 1 handler launching Studio's authoritative pipeline and returning the JSON `{ streamId, conversationId, status: "started", generationCreatedAt }` handshake.
- `src/app/api/librechat-fe/agents/chat/stream/[streamId]/route.ts` — Phase 2 authenticated SSE stream endpoint.
- `src/app/api/librechat-fe/agents/chat/active/route.ts` — Returns real live `{ activeJobIds }` for the authenticated user.

---

## 4. Real Live Browser Proof

Screenshot: **`docs/reports/evidence/two-phase-fix/01-assistant-bubble.png`**

- **User message**: `Say hello in five words as Studio.`
- **Rendered Assistant Bubble (NORMAL LibreChat bubble — ZERO error wrapper!)**:
  > **Studio**  
  > `Studio awakens. Architecture awaits. 🏛️✨`  
  > *(Action bar visible: Read Aloud, Copy, Edit, Regenerate, More)*
- **Sidebar persisted**: `Chats → Today → Say hello in five words as Studio`
- **Model**: `Nemotron 3 Ultra (Free)` · `High ▾` · `Studio — AI Architectural & 3D Design Workspace`

---

## 5. Remaining Note (Non-Blocking for Local Single-Instance)

- `generation-jobs.ts` stores active jobs in-memory per server instance with automatic 5-minute cleanup. Multi-instance serverless hosting can later swap the active-job map to Redis/Supabase if cross-instance mid-stream reconnect is required.
- Hosted Supabase migration `20261231000045` and `STUDIO_ADMIN_EMAIL`/`STUDIO_ADMIN_PASSWORD` remain pending explicit hosted deployment approval.
