# STUDIO — LEGACY FRONTEND RETIREMENT

## Permanently Deleted Files
- `src/components/chat/chat-workspace.tsx`
- `src/components/chat/unified-object-viewer.tsx`
- `src/components/chat/welcome-screen.tsx`
- `src/components/chat/composer.tsx`
- `src/components/chat/message-list.tsx`
- `src/components/chat/progress-indicator.tsx`
- `src/components/chat/mascot.tsx`
- `src/components/chat/monument-viewer.tsx`
- `src/components/chat/artifact-viewer.tsx`

## Route Cutover
- `src/app/app/page.tsx`: Authenticates via `requireUser()` and redirects to `process.env.LIBRECHAT_URL ?? "http://localhost:3080"`.
- Preserved: `/app/projects`, `/app/artifacts`, `/app/artifacts/[id]`, `/app/settings`, `/app/search`, and all `/api/*` backend routes.
