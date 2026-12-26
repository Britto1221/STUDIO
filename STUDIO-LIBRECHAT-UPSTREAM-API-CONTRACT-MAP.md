# STUDIO — LIBRECHAT UPSTREAM API CONTRACT MAP (`v0.7.7`)

Source: `vendor/librechat/packages/data-provider/src/api-endpoints.ts` (`4d04904af36734f3e6703cfb61c183929f9de560`).

| Upstream Endpoint | Data-Provider Helper | Studio Backend Target |
|---|---|---|
| `GET /api/config` | `config()` | Studio startup config (registration disabled, single-user, `Studio` custom endpoint) |
| `GET /api/endpoints` | `aiEndpoints()` | Studio `OPENROUTER_MODEL_REGISTRY` endpoint descriptor |
| `GET /api/models` | `models()` | `OPENROUTER_MODEL_REGISTRY` (`Luna 6`, `Sol 6.2`, `Sonnet 5.6`, `Opus 5.6`, `Haiku 5.6`) |
| `GET /api/user` | `user()` | Studio `requireUser()` Supabase user profile |
| `GET /api/convos` | `conversations()` | Studio `listConversations(supabase)` (Supabase PostgreSQL) |
| `GET /api/convos/:id` | `conversationById(id)` | Studio `getConversation(supabase, id)` |
| `POST /api/convos/update` | `updateConversation()` | Studio `updateConversation(supabase, ...)` |
| `POST /api/convos/clear` | `deleteConversation()` | Studio `deleteConversation(supabase, ...)` |
| `GET /api/messages/:conversationId` | `messages()` | Studio `getConversationWithMessages(supabase, id)` |
| `POST /api/ask/:endpoint` | `ask` / SSE stream | `forwardLibreChatWithTrustedIdentity()` → `handleLibreChatCompletions()` (with `CHAT_AGENT_SYSTEM`, `prepareModelContext()`) |
| `POST /api/ask/:endpoint/abort` | `abortRequest(endpoint)` | `AbortController` cancellation propagation |
| `POST/GET /api/files` | `files()`, `images()` | Studio Supabase storage & attachment validation (`checkFileBytes()`) |
