# STUDIO — OFFLINE SYSTEM PROMPT AUDIT

## Decision: **`NO-GO`** (Defect Identified)
- **Source of Canonical System Prompt:** `CHAT_AGENT_SYSTEM` and `REFERENCE_BUILD_SYSTEM` exist in `src/app/api/chat/route.ts`.
- **Finding:** `src/app/api/librechat/v1/chat/completions/route.ts` does **not** currently prepend `CHAT_AGENT_SYSTEM` to `prepareModelContext()` or forward `contextMessages` to an OpenRouter inference boundary.
- **Status:** Defect documented honestly; not fabricated.
