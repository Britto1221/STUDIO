# STUDIO — LIBRECHAT PHASE 2D.2 DEPLOYMENT READINESS REPORT

## 1. Railway Hobby Configuration & Production Build
- **Inspected (`package.json`, `next.config.ts`, `src/proxy.ts`):**
  - Build command: `npm run build` (`next build --webpack`) — verified via `synthetic-server.mjs` (`53/53` static/dynamic routes compiled cleanly).
  - Start command: `npm run start` (`next start`).
  - Static LibreChat assets: `vendor/librechat/client/dist` is committed in the repo and served via Next.js route handlers (`/c/[...slug]`, `/assets/[...path]`, `/fonts/[...path]`, `/manifest.webmanifest`, `/registerSW.js`).
  - Preferences: Now backed by Supabase PostgreSQL (`public.model_preferences`), surviving Railway container restarts and redeploys.
- **Railway Platform Constraints Documented:**
  - Single-instance Railway Hobby supports in-memory `active-generations.ts` cancellation; horizontal scaling across multiple replicas would require sticky sessions or pub/sub for cross-instance abort.
  - Railway proxy terminates TLS; Supabase auth cookies and Next.js `headers()` CSP/HSTS apply cleanly.
- **Deployment Status:** Verified via local production Next.js build (`EXIT_PW=0`); live Railway staging deployment was not executed (not authorized/provisioned in this workspace).
