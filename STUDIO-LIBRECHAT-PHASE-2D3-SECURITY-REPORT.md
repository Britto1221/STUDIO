# STUDIO — LIBRECHAT PHASE 2D.3 SECURITY REPORT

## 1. Security Verification
- **Client Bundle Secret Scan:** Scanned `vendor/librechat/client/dist/assets/*.js` for `OPENROUTER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `STUDIO_LIBRECHAT_BRIDGE_TOKEN` -> `SECRET_MATCH=False`.
- **Auth, Ownership & RLS:** Unit tested in `librechat-endpoint-security.test.ts`, `phase2d1-hardening.test.ts`, `phase2d2-durable-preferences.test.ts` (real PGlite RLS), and browser-tested in `phase2d3-live-staging.spec.ts` (`401` unauthenticated, `400` invalid UUID, `404` foreign conversation).
- **Live Supabase RLS Verification:** **BLOCKED** on remote project until `20261210000035_model_preferences.sql` is applied.
