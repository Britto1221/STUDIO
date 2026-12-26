# STUDIO — PHASE 1.4 IDENTITY PROPAGATION
- **Decision:** **`GO`** (Offline Server-Side Proxy)
- Added `forwardLibreChatWithTrustedIdentity()` in `src/features/librechat-integration/proxy.ts` to sign short-lived HMAC-SHA256 `x-studio-user-assertion` headers from the authenticated server-side user ID.
- Verified in `tests/unit/3d-engine/phase14-offline-pipeline.test.ts` and `librechat-endpoint-security.test.ts`.
