# STUDIO — LIBRECHAT API ADAPTER CONTRACTS

| Endpoint | Status | Auth | Studio Service |
|---|---|---|---|
| `GET /api/librechat-fe/config` | `Implemented` & `Tested` | Public startup config | Static Studio config (`registrationEnabled: false`) |
| `GET /api/librechat-fe/user` | `Implemented` & `Tested` | `currentUser()` (`401`) | Supabase user profile |
| `GET /api/librechat-fe/endpoints` | `Implemented` & `Tested` | `currentUser()` (`401`) | `OPENROUTER_MODEL_REGISTRY` |
| `GET /api/librechat-fe/models` | `Implemented` & `Tested` | `currentUser()` (`401`) | `OPENROUTER_MODEL_REGISTRY` |
| `GET /api/librechat-fe/convos` | `Implemented` & `Tested` | `currentUser()` (`401`) | `listConversations(supabase)` |
| `GET /api/librechat-fe/messages/[conversationId]` | `Implemented` & `Tested` | `currentUser()` (`401`) + `UUID_RE` (`400`) | `getConversationWithMessages(supabase, id)` |
| `POST /api/librechat-fe/chat` | `Implemented` & `Tested` | `currentUser()` (`401`) | `forwardLibreChatWithTrustedIdentity()` → `handleLibreChatCompletions()` |
| `POST /api/librechat-fe/files` | `Deferred` | — | Planned for Phase 2D |
