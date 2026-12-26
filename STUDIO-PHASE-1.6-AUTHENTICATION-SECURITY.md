# STUDIO — PHASE 1.6 AUTHENTICATION & SECURITY
- `STUDIO_LIBRECHAT_BRIDGE_TOKEN` constant-time check + HMAC-SHA256 `x-studio-user-assertion` (`src/features/librechat-integration/identity.ts`, `proxy.ts`).
- Tested in `librechat-endpoint-security.test.ts` and `phase14-offline-pipeline.test.ts`.
