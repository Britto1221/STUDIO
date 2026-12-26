# STUDIO — LIBRECHAT PHASE 1.2 BYOK ARCHITECTURE

- LibreChat stores user-supplied Anthropic BYOK keys encrypted in MongoDB (`CREDS_KEY` / `CREDS_IV`).
- Studio's `/api/librechat/v1/chat/completions` never logs, stores, or exposes user BYOK keys and never silently substitutes a server-owned key.
