# STUDIO — PHASE 1.6 RUNTIME ENVIRONMENT
- **Docker:** Not installed in this Windows environment (`docker --version` failed).
- **Pinned Compose:** `docker-compose.librechat.yml` pins `ghcr.io/danny-avila/librechat:v0.7.7` and `mongo:7`.
- **Production URL Guard:** `src/lib/librechat-url.ts` (`resolveLibreChatUrl()`) blocks missing or non-HTTP(S) `LIBRECHAT_URL` in production.
