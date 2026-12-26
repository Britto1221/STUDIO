# STUDIO — OPENROUTER PHASE 2 REQUEST INTEGRATION
- **Status:** `Implemented` & `Integration tested` (offline) in `src/app/api/librechat/v1/chat/completions/route.ts`.
- Validates `body.model` via `resolveOpenRouterModel()`, `body.reasoning_effort` via `validateReasoningEffort()`, and prepares context via `prepareModelContext()`.
- Tested in `tests/unit/3d-engine/librechat-endpoint-security.test.ts` (`400` on unknown model or `high` effort on `Haiku 5.6`; `200` on `Sonnet 5.6` + `medium`).
