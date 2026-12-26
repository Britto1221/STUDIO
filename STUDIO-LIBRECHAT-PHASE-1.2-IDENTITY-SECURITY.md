# STUDIO — LIBRECHAT PHASE 1.2 IDENTITY SECURITY

- **Signed Identity Assertions (`src/features/librechat-integration/identity.ts`):**
  - `signStudioUserAssertion()` / `verifyStudioUserAssertion()` using HMAC-SHA256 + `timingSafeEqual()`.
  - Validates `iss === "librechat-bridge"`, `aud === "studio-backend"`, and `exp > nowSec`.
- **Route Enforcement (`src/app/api/librechat/v1/chat/completions/route.ts`):**
  - Requires both `Bearer STUDIO_LIBRECHAT_BRIDGE_TOKEN` and `x-studio-user-assertion`.
  - Rejects forged/expired assertions with `401` and `body.user` mismatches with `403`.
