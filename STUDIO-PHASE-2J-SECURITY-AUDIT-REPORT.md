# STUDIO — PHASE 2J SECURITY AUDIT REPORT

## 1. Verdict: **PASS** (Locally Verified) / **BLOCKED** (Remote Supabase RLS Probe)
- **Verified Controls:**
  - `currentUser()` + Supabase cookie auth on all `/api/*` and `/c/*` routes (`401` / `/login?next=...`).
  - `UUID_RE` (`400`) + `getConversation()` ownership (`404`) on all conversation/artifact routes.
  - `serveLibreChatDistFile()` path traversal containment (`403`).
  - `OPENROUTER_API_KEY` and `STUDIO_LIBRECHAT_BRIDGE_TOKEN` server-side only (`SECRET_MATCH=False` in `vendor/librechat/client/dist/assets/*.js`).
  - Durable `model_preferences` RLS verified in PGlite (`phase2d2-durable-preferences.test.ts`); remote Supabase RLS awaits applying `20261210000035_model_preferences.sql`.
