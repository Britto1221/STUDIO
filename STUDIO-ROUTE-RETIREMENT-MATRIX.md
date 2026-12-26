# Studio Route Retirement Matrix

| Surface / Route | Status | Action Taken | Notes |
| --- | --- | --- | --- |
| `/c/new`, `/c/:conversationId` | **Retained** | Active | Native LibreChat chat experience |
| `/search` | **Retained** | Active | Conversation search |
| `/c/settings` | **Retained & Extended** | Active | Added AI Usage & Cost Breakdown dashboard |
| `/c/artifacts/:artifactId` | **Retained** | Active | Opens from inline chat artifact cards |
| `/c/projects`, `/c/projects/:projectId` | **Retired (LibreChat)** | Removed from `StudioNavLinks.tsx` & `routes/index.tsx` | Not part of simplified Studio scope |
| `/c/artifacts` (standalone library) | **Retired (LibreChat)** | Removed from `StudioNavLinks.tsx` & `routes/index.tsx` | Artifacts are accessed from chat cards |
| `/c/creations`, `/c/references` | **Retired (LibreChat)** | Removed from `StudioNavLinks.tsx` & `routes/index.tsx` | Not part of simplified Studio scope |
| `/app/*` (all legacy Next.js pages) | **Preserved** | Unchanged | Held until explicit production cutover approval |
