# STUDIO — PHASE 1.4 SYSTEM PROMPT INTEGRATION
- **Decision:** **`GO`** (Offline)
- Extracted canonical `CHAT_AGENT_SYSTEM` and `REFERENCE_BUILD_SYSTEM` into `src/lib/chat/system-prompts.ts` (reused by both `src/app/api/chat/route.ts` and `src/features/librechat-integration/completions-handler.ts`).
- Client-supplied `role: "system"` messages are stripped before `CHAT_AGENT_SYSTEM` is prepended at `messages[0]`.
- Verified in `tests/unit/3d-engine/phase14-offline-pipeline.test.ts`.
