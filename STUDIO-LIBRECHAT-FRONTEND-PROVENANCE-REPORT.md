# STUDIO — LIBRECHAT FRONTEND PROVENANCE & FEATURE-PARITY REPORT

## 1. Source Provenance Finding
- **`src/components/librechat/librechat-studio-shell.tsx`:** **Newly implemented** for Studio (LibreChat-inspired React UI). It does **not** import or bundle upstream `danny-avila/LibreChat` client packages.
- **`package.json`:** Contains **0** upstream LibreChat packages (`librechat-data-provider`, `@librechat/*`).
- **`/api/librechat-fe/models` & `/api/librechat-fe/chat`:** **Newly implemented** Studio Next.js compatibility endpoints backed by Studio's Supabase auth, `forwardLibreChatWithTrustedIdentity()`, `handleLibreChatCompletions()`, `CHAT_AGENT_SYSTEM`, and `OPENROUTER_MODEL_REGISTRY`.

---

## 2. Feature Parity Matrix

| Feature | Classification | Notes |
|---|---|---|
| Model selector (`Luna 6`, `Sol 6.2`, `Sonnet 5.6`, `Opus 5.6`, `Haiku 5.6`) | `Newly implemented` | `LibreChatStudioShell` (`#lc-model-select`) |
| Reasoning-effort selector | `Newly implemented` | Dynamic per-model options + automatic fallback |
| Projects interface | `Newly implemented` (Studio) | Existing `/app/projects` & `/app/projects/[id]` |
| Responsive layout (desktop + mobile) | `Newly implemented` | `AppShell` + `LibreChatStudioShell` (verified in Playwright) |
| Streaming | `Newly implemented` | Real SSE reader in `LibreChatStudioShell` |
| Cancellation / Stop / Retry / Regeneration / Message editing | `Missing` | Not yet wired in `LibreChatStudioShell` |
| Context-window display | `Missing` | Token/context meter not yet displayed in `LibreChatStudioShell` |
| File upload | `Missing` | Attachment upload button not yet wired in `LibreChatStudioShell` |
| Tool execution & architectural progress | `Missing` | Progress indicator not yet wired in `LibreChatStudioShell` |
| Welcome screen | `Newly implemented` | Minimal greeting + model/effort indicator |
| Conversation history | `Adapted` (Studio) | `AppShell` loads Supabase `conversations`; `LibreChatStudioShell` holds turn state in client memory |
| Attachments & artifact presentation | `Newly implemented` (Studio) | `/app/artifacts` & `/app/artifacts/[id]` (`ArtifactPresentation`) |
| Settings & preferences | `Newly implemented` (Studio) | Existing `/app/settings` |

---

## 3. Backend Preservation & Blockers
- **Backend Preserved:** 100% Supabase PostgreSQL + Studio intelligence (`CHAT_AGENT_SYSTEM`, `prepareModelContext()`, `saveChatArtifactReply()`, `revisions.ts`, `UnifiedWebGLRenderer`, `budgetClaudeCall()`). Zero MongoDB, zero Docker.
- **Live OpenRouter Blocker:** `OPENROUTER_API_KEY` is not configured (`OPENROUTER_ENV_PRESENT=False`).

---

## 4. Recommended Minimal Next Steps
1. Add Stop/Abort (`AbortController`), Retry, Regeneration, File Upload, Context-Window Meter, and Tool Progress to `LibreChatStudioShell` (or mount extracted upstream `@librechat/client` components if upstream packages are vendored).
2. Configure `OPENROUTER_API_KEY` to resolve the 5 OpenRouter model IDs against `/api/v1/models` and run live inference verification.
