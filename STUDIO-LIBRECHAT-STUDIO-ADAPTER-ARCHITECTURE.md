# STUDIO — LIBRECHAT STUDIO ADAPTER ARCHITECTURE

## 1. Preserved Authorities (Zero MongoDB / Zero Express / Zero Docker)
- **Auth & Ownership:** Studio Supabase Auth (`requireUser()`, `currentUser()`).
- **Persistence:** Studio Supabase PostgreSQL (`conversations`, `messages`, `artifacts`, `projects`, `revisionMeta`).
- **AI & 3D Intelligence:** `CHAT_AGENT_SYSTEM`, `prepareModelContext()`, `OPENROUTER_MODEL_REGISTRY`, `DesignRecord`, Tool Orchestrator, `ScenePlan`, `UnifiedWebGLRenderer`, `budgetClaudeCall()`.
- **Model Priority:** `Session override > Workspace preference > Global default`.

## 2. Proposed Implementation Sequence (Next Phases)
1. **Phase 2B.1:** Build `vendor/librechat/client` into persistent `~/lc-wsl`, copy `dist/` to `vendor/librechat/client/dist`, and run static HTTP smoke test.
2. **Phase 2C:** Implement the `librechat-data-provider` REST + SSE adapter routes under `/api/librechat-fe/*` (or `/api/*` when mounted) backed by Supabase PostgreSQL.
3. **Phase 2D:** Mount the built LibreChat SPA at `/chat` (or `/app` after Playwright acceptance passes), preserving `/app/projects`, `/app/artifacts`, and `/app/settings`.
