# STUDIO — OFFLINE LIBRECHAT CONNECTIVITY AUDIT

## Decision: **`NO-GO`** (Static & Route Contract Verified; Identity Proxy Gap Identified)
- **Verified:** `POST /api/librechat/v1/chat/completions` matches `librechat.yaml` `baseURL` (`http://host.docker.internal:3000/api/librechat/v1`) and passes `offline-integration-audit.test.ts`.
- **Gap Identified:** `librechat.yaml` sends `Authorization: Bearer ${STUDIO_LIBRECHAT_BRIDGE_TOKEN}`, whereas `route.ts` also requires `x-studio-user-assertion` (which must be injected by a trusted server-side proxy/middleware).
- **Docker/Runtime:** Not tested in live LibreChat container (`docker` unavailable).
