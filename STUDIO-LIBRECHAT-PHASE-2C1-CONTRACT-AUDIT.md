# STUDIO — LIBRECHAT PHASE 2C.1 CONTRACT AUDIT

- Inspected `vendor/librechat/packages/data-provider/src/api-endpoints.ts` (`4d04904af36734f3e6703cfb61c183929f9de560`).
- **Mismatches Closed in Phase 2C.1:**
  - `GET /api/librechat-fe/convos/[conversationId]` (matches `conversationById(id)`)
  - `POST /api/librechat-fe/convos/update` (matches `updateConversation()`, `{ arg: { conversationId, title, isArchived, model } }`)
  - `POST /api/librechat-fe/convos/clear` (matches `deleteConversation()`, `{ arg: { conversationId } }`)
  - `POST /api/librechat-fe/ask/[endpoint]` (matches `/api/ask/:endpoint`, creates/validates conversation, appends user message, streams SSE via `handleLibreChatCompletions()`)
- **Deferred:** `/api/librechat-fe/files` upload adapter and message edit/regenerate persistence hooks.
