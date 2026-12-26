# STUDIO — LIBRECHAT DEPLOYMENT PLAN

- **Topology:**
  1. `librechat` (Node/Express + React, port 3080) + `mongodb` + `meilisearch`
  2. `studio-backend` (Next.js 16 + `UnifiedWebGLRenderer` + `/app/artifacts/[id]`, port 3000)
  3. `supabase` (PostgreSQL + Auth + Storage)
- **Routing:** Reverse proxy routes `/api/studio/*` and `/app/artifacts/*` to `studio-backend`, and `/` to `librechat`.
- **Rollback:** Keep Studio's `/app` route active behind feature flag until LibreChat cutover is verified.
