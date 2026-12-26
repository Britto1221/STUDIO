# Studio — Backend Integration Report

## API Endpoints & Supabase Persistence
- `/api/librechat-fe/user` (`GET`): Authenticates via `currentUser()` and reads `profiles.display_name` (guarded for mocked unit tests).
- `/api/librechat-fe/projects` (`GET`, `POST`) & `/api/librechat-fe/projects/[projectId]` (`GET`, `PATCH`, `DELETE`): Full CRUD against Supabase `projects`, returning associated `conversations` and `artifacts` via `listArtifacts()`.
- `/api/librechat-fe/artifacts` (`GET`) & `/api/librechat-fe/artifacts/[artifactId]` (`GET`): Queries `artifacts` and computes revision lineage via `filterRevisionsForArtifact()`.
- `/api/librechat-fe/convos` (`GET` with `?search=`): Queries `listConversations()` scoped by Supabase RLS.
- `/api/search/enable` (`GET`): Returns `true` to enable native LibreChat sidebar search.
- `/api/librechat-fe/settings` (`GET`, `POST`): Reads/updates `profiles` (`display_name`, `units`, `theme`, `ai_enabled`, `storage_bytes`).
- `/api/librechat-fe/preferences` (`GET`, `POST`): Enforces `Conversation > Workspace > Global default` priority in `model_preferences`.
