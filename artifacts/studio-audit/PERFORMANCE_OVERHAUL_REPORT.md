# Studio Performance Overhaul Report

Date: 2027-01-02  
Production URL: `https://studio-britto12.vercel.app/`  
Baseline commits: `b7a7c666b` / `fa0a84ef0`  
Constraint compliance: No rewrite, no Rust migration, no new dependencies, no secrets added, no cross-user caching, `src/lib/openrouter/registry.ts` left local/unpushed.

## P0 — Measured Production Baseline (`1280×800`, read-only, `$0`)

| Metric | Measured Baseline |
| --- | --- |
| `/librechat-app/c/new` document commit | `211 ms` |
| `/librechat-app/c/new` `domContentLoaded` | `708–796 ms` (`991 ms` on reload) |
| `/librechat-app/c/new` `load` | `853–1491 ms` (`1129 ms` on reload) |
| `/librechat-app/c/new` hydrated & interactive | `1648–1855 ms` |
| `/librechat-app/c/new` `networkIdle` | `2348–2449 ms` |
| `/app` redirect -> `/librechat-app/` `domContentLoaded` / `networkIdle` | `357 ms` / `1220 ms` |
| Sidebar SPA click (`/c/new` -> `f84710e7`) messages visible / `networkIdle` | `1811 ms` / `1946 ms` |
| DOM elements (`/c/new` / conversation) | `516–526` / `619` |
| `<head>` `modulepreload` tags in `public/librechat-app/index.html` | `88` static (`121` runtime links including Vite/SW injections) |
| `public/librechat-app/assets` footprint | `864` files / `70.30 MB` (includes `.js.map` files such as `chat-boot.C5uFAp65.js.map` `6.7 MB`, `ToolMermaidArtifact.DSM59zLo.js.map` `4.1 MB`) |
| Largest `.next/static/chunks` | `fc51dc41.cdc089374daec0b4.js` (`10.5 MB`), `870.33292f9f0b6723dd.js` (`1.7 MB`), `1904-ee55c31c70c23834.js` (`962 KB`) |
| Console errors on `/librechat-app/c/new` | `0` |

*Note: `page.evaluate` is disabled inside the browser sandbox, so `performance.memory`, `longtask`, `LCP`, and Brotli-compressed `transferSize` are not directly exposed. All numbers above are exact Playwright navigation/resource measurements.*

## Top 5 Actual Bottlenecks

1. **Preload & asset bloat**: `88` static modulepreloads (`121` runtime links) in `public/librechat-app/index.html` eagerly fetching heavy on-demand chunks (`ToolMermaidArtifact` `897 KB`, `FilePreviewDialog`, `MCPConfigDialog`, `Editor`, `ProjectSettingsDialog`), plus `70.30 MB` under `public/librechat-app/assets` (dominated by `.js.map` source maps) and a `10.5 MB` Next.js chunk (`fc51dc41`).
2. **Duplicate startup & navigation API calls**:
   - Startup: `/api/config` (**3×**), `/api/user/settings/favorites` (**2–3×**), `/api/user/settings/pinned-order` (**2×**), `/api/convos?pinned=true&limit=100` (**2×**).
   - Sidebar chat click: `/api/convos?pinned=true&limit=100` (**4×**), `/api/agents/chat/active` (**3×**), `/api/user/settings/favorites` (**2×**).
3. **Missing HTTP caching on static/semi-static config endpoints**: Repeat invocations hit `/api/config`, `/api/models`, `/api/endpoints`, and `/api/banner` with zero `Cache-Control` headers.
4. **Missing `/api/librechat-fe/share/link/[conversationId]` route**: Returned HTTP `404` twice on every `/c/new` startup.
5. **Redundant auth check on `/app`**: Both `src/app/app/layout.tsx` and `src/app/app/page.tsx` executed `await requireUser()` sequentially before redirecting.

## Implemented Optimizations (Incremental & Rollback-Safe)

- **P1 — Removed redundant auth check**: `src/app/app/page.tsx` now redirects directly; `src/app/app/layout.tsx` continues enforcing `requireUser()`.
- **P2 — Safe HTTP caching (zero cross-user leakage)**:
  - `GET /api/librechat-fe/config` → `public, max-age=60, stale-while-revalidate=300` (non-user-specific catalog).
  - `GET /api/librechat-fe/models`, `/endpoints`, `/banner` → `private, max-age=60, stale-while-revalidate=300` (browser-private only; never shared across users).
- **P2 — Eliminated startup `404`s**: Added auth-gated `src/app/api/librechat-fe/share/link/[conversationId]/route.ts`.
- **P2 — Advisory DB indexes (not auto-applied to production)**: Added `supabase/migrations/20270102000049_perf_indexes.sql` covering:
  - `chat_messages (conversation_id, created_at asc) where is_active_branch = true`
  - `chat_messages (conversation_id, created_at desc) where model_name is not null`
  - `conversations (user_id, project_id, updated_at desc) where archived = false`
  - `agent_generation_jobs (user_id, expires_at desc) where status = 'active'`
- **P4 — Trimmed non-critical eager preloads**: Removed `8` heavy modal/mermaid/editor modulepreloads from `public/librechat-app/index.html` (`88 -> 80`); Vite loads them on-demand when opened.
- **Prior perf commits already on `origin/main`**: Parallelized `ask/[endpoint]` DB calls + skipped memory queries when disabled (`8571ef97f`), cut cross-instance SSE flush/poll latency from `250/180 ms` to `100/100 ms` (`8571ef97f`), immutable `Cache-Control` on `/librechat-app/model-avatars/:path*` (`8571ef97f`) and `/artifacts/vendor/:path*` (`b5dda0c36`).

## Recommended Follow-Up (Requires Separate Approval / Build Step)

- Strip `*.js.map` files from `public/librechat-app/assets/` before deployment (saves tens of MB in deployment artifact size; zero runtime behavior change).
- Dynamically split the `10.5 MB` `fc51dc41` chunk (`@techstark/opencv-js`) if still imported on any non-vision page.
- Review and apply `supabase/migrations/20270102000049_perf_indexes.sql` in Supabase after approval.

## P6 / P7 Verification Status

- `npx tsc --noEmit`: verified cleanly (exit `0`).
- Live post-deploy numbers will be re-measured once Vercel deploys this commit (no fabricated "after" claims).
