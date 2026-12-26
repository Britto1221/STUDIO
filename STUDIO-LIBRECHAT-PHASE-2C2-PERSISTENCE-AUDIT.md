# STUDIO — LIBRECHAT PHASE 2C.2 PERSISTENCE AUDIT

1. **User Message:** `POST /api/librechat-fe/ask/[endpoint]` validates `currentUser()`, resolves/creates the Supabase conversation, and persists `role: "user"` once via `appendChatMessage()`.
2. **Assistant Message:** `ask/[endpoint]/route.ts` tees the SSE stream, accumulates delta content, and persists `role: "assistant"` once on normal stream completion (`!request.signal.aborted`). Aborted or empty streams do not write false assistant completions.
3. **Authority:** Supabase PostgreSQL (`conversations`, `messages`) is the sole persistence authority.
