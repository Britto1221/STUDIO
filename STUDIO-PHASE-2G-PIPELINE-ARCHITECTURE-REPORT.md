# STUDIO — PHASE 2G PIPELINE ARCHITECTURE REPORT

## 1. End-to-End Execution Path
`User Prompt -> LibreChat (/c/new) -> POST /api/ask/[endpoint] -> forwardLibreChatWithTrustedIdentity -> handleLibreChatCompletions -> routeLibreChatToStudio / OpenRouter -> saveArtifact (Supabase public.artifacts) -> appendChatMessage (Supabase public.chat_messages) -> SSE final -> /app/artifacts/[id]`

## 2. Source Files & Integration Gap Repaired
- **Gap Discovered:** `src/features/librechat-integration/adapter.ts` (`routeLibreChatToStudio`) emitted synthetic `studio-${conversationId.slice(0, 8)}` IDs without persisting rows to `public.artifacts`, causing `/app/artifacts/[id]` (`UUID_RE.test(id)`) to return 404.
- **Fix Applied (`src/app/api/ask/[endpoint]/route.ts`):** Persisted real UUID `ArtifactRow`s via `saveArtifact()` (with `projectId`, `conversationId`, `parentId`, `version`, and `revisionMeta: { logicalArtifactId, revisionNumber }`) and rewrote the response link to `/app/artifacts/<uuid>`.
- **Hydration Defect Fixed (`src/components/artifacts/artifact-presentation.tsx`):** Replaced locale-dependent `new Date(updatedAt).toLocaleDateString()` with deterministic `updatedAt.slice(0, 10)` to eliminate React hydration error #418.
