# Studio Final Route Consolidation

| Route Group | Status | Notes |
| --- | --- | --- |
| `/c/new`, `/c/:conversationId`, `/search`, `/c/settings`, `/c/artifacts/:artifactId`, `/embed/artifacts/:id` | **KEEP (Active)** | Simplified Studio product scope |
| `/login`, `/reset-password`, `/about`, `/privacy`, `/terms` | **KEEP (Auth & Legal)** | Public auth and legal routes |
| `/api/ask/*`, `/api/edit/*`, `/api/convos/*`, `/api/messages/*`, `/api/librechat-fe/*`, `/api/librechat/*`, `/api/health` | **KEEP (API)** | Required by LibreChat, coordinator, usage accounting, and health checks |
| `/app/projects/*`, `/app/artifacts`, `/app/creations/*`, `/app/references`, `/app/measure/*`, `/app/vision/*`, `/app/architecture-lab` | **PRESERVED UNTIL CUTOVER** | Removed from LibreChat sidebar & router; Next.js `/app/*` routes preserved untouched until explicit cutover authorization |
