# STUDIO — LIBRECHAT PHASE 1 SECURITY RESULTS

- **Bearer Token Auth (`src/app/api/librechat/v1/chat/completions/route.ts`):** Rejects missing or mismatched `STUDIO_LIBRECHAT_BRIDGE_TOKEN` with HTTP `401` (`auth_error`).
- **Request Validation (`routeLibreChatToStudio()`):** Rejects empty `userId`, `conversationId`, or `message` with `400` (`INVALID_REQUEST`).
- **Secret Isolation:** `STUDIO_LIBRECHAT_BRIDGE_TOKEN` and `ANTHROPIC_API_KEY` remain server-side only.
