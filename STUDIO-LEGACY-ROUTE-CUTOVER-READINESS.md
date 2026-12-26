# Studio Legacy Route Cutover Readiness

**Timestamp:** 2026-12-26T07:11+05:30  
**Status:** **PLAN READY — AWAITING EXPLICIT CUTOVER AUTHORIZATION**

## Auth & Post-Login Redirect Dependencies Identified
- `src/app/auth/callback/route.ts` (lines 12–13): currently defaults `next` to `"/app"`.
- `src/proxy.ts` (lines 14–15, 49): currently protects `/app` and redirects signed-in `/login` visitors to `"/app"`.
- **Cutover requirement:** Update `auth/callback/route.ts` and `proxy.ts` default target from `"/app"` to `"/c/new"` atomically when enabling `/app/*` redirects.

## Route & API Disposition Matrix
| Route / API | Disposition | Evidence & Notes |
| --- | --- | --- |
| `/c/new`, `/c/:conversationId`, `/search`, `/c/settings`, `/c/artifacts/:artifactId`, `/embed/artifacts/:id` | **KEEP** | Core retained Studio scope |
| `/login`, `/reset-password`, `/about`, `/privacy`, `/terms` | **KEEP** | Auth & legal |
| `/api/health`, `/api/account/export`, `/api/auth/*`, `/api/ask/*`, `/api/edit/*`, `/api/convos/*`, `/api/messages/*`, `/api/models`, `/api/endpoints`, `/api/config`, `/api/librechat/*`, `/api/librechat-fe/artifacts*`, `/api/librechat-fe/ask*`, `/api/librechat-fe/convos*`, `/api/librechat-fe/messages*`, `/api/librechat-fe/models`, `/api/librechat-fe/preferences`, `/api/librechat-fe/settings`, `/api/librechat-fe/usage`, `/api/librechat-fe/user`, `/api/librechat-fe/config`, `/api/librechat-fe/endpoints` | **KEEP** | Active LibreChat, coordinator, artifact, and usage accounting endpoints |
| `/app`, `/app/search`, `/app/settings`, `/app/artifacts/[id]` | **REDIRECT** (at cutover) | `307` to `/c/new`, `/search`, `/c/settings`, `/c/artifacts/[id]` |
| `/app/projects/*`, `/app/artifacts`, `/app/creations/*`, `/app/references`, `/app/measure/*`, `/app/vision/*`, `/app/architecture-lab` | **DEPRECATE -> RETIRE** (at cutover) | Zero callers from `/c/*`; `307` to `/c/new` at cutover while keeping DB tables read-only |
| `/api/chat`, `/api/conversations`, `/api/vision/*`, `/api/agent/coordinator`, `/api/librechat-fe/chat`, `/api/librechat-fe/projects*`, `/api/librechat-fe/references` | **DEPRECATE** | Zero callers in `vendor/librechat/client/src/`; retain temporarily while `/app/*` is preserved |

## Rollback Strategy
- `307` redirects in `next.config.ts` / `proxy.ts` and the `auth/callback` default target are single-commit reversible without deleting any `/app/*` DB tables or user records.
