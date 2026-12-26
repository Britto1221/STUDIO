# Studio Legacy Retirement Recommendation

**Policy:** Existing `/app/*` production routes are **preserved until explicit cutover authorization**. No `/app/*` routes or database tables were deleted.

| Route / Surface | Classification | Rationale & Impact |
| --- | --- | --- |
| `/c/*`, `/search`, `/embed/artifacts/[id]` | **KEEP** | Core simplified LibreChat chat, search, settings, and artifact viewer |
| `/api/ask/*`, `/api/edit/*`, `/api/convos/*`, `/api/messages/*`, `/api/librechat-fe/*`, `/api/librechat/*` | **KEEP** | Required by LibreChat v0.7.7 frontend, coordinator, and usage accounting |
| `/app` | **REDIRECT** (at cutover) | Redirect authenticated root `/app` to `/c/new` once cutover is authorized |
| `/app/artifacts/[id]` | **MERGE / REDIRECT** (at cutover) | Superseded by `/c/artifacts/[id]` + `/embed/artifacts/[id]` |
| `/app/projects/*` | **REMOVE** (at cutover) | Retired from simplified product scope; retain DB tables read-only for historical records |
| `/app/artifacts` (library) | **REMOVE** (at cutover) | Artifacts are opened from inline chat cards |
| `/app/creations/*`, `/app/references` | **REMOVE** (at cutover) | Retired from simplified product scope |
| `/app/measure/*`, `/app/vision/*`, `/app/architecture-lab` | **DEPRECATE / REMOVE** (at cutover) | Legacy standalone tool pages; keep shared geometry/vision backend modules used by coordinator |
| `/app/search`, `/app/settings` | **REDIRECT** (at cutover) | Superseded by `/search` and `/c/settings` |
