# STUDIO — LIBRECHAT PHASE 1.2 AUTHORIZATION TESTS

- `tests/unit/3d-engine/librechat-endpoint-security.test.ts` (3 tests passed):
  1. Missing/invalid bridge token → `401`
  2. Forged (`forged.sig`) or expired (`expOffsetSec = -60`) assertion → `401`; `body.user` mismatch → `403`
  3. Valid non-streaming (`chat.completion`) & streaming (`text/event-stream` + `data: [DONE]`) → `200`
