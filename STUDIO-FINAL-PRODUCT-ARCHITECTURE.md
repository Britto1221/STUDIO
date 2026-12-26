# Studio Final Product Architecture

**Date:** 2026-12-25  
**Branch:** `poc/architectural-engine`

## 1. Product Scope
Studio's LibreChat-powered workspace (`/c/*`) is simplified to the core AI-first product:
- **Chat (`/c/new`, `/c/:conversationId`):** Native LibreChat v0.7.7 interface (pinning commit `4d04904af36734f3e6703cfb61c183929f9de560`), streaming responses via OpenRouter, conversation history, rename/delete, search, model selection, and inline architectural/3D artifact cards.
- **Sidebar (`vendor/librechat/client/src/components/Nav/StudioNavLinks.tsx` + `Nav.tsx`):** Contains only `New chat`, `Search messages`, Studio navigation (`Chat`, `Search`, `Settings`), `Conversations` history, and `AccountSettings` profile/logout.
- **Artifact Presentation Viewer (`/c/artifacts/:artifactId`):** Preserved for inline chat artifact cards via `/embed/artifacts/[id]`, presenting 3D/architectural views (`3D`, `Front`, `Side`, `Plan`, `Section`, `Rooms`, `Details`) and version history (`v1`, `v2`, ...) without exposing a traditional manual editor.
- **Settings (`/c/settings`):** Renders account export plus the **AI Usage & Cost Breakdown** dashboard (`[data-testid="ai-usage-dashboard"]`) backed by `GET /api/librechat-fe/usage`.
- **Production Routing Preservation:** Existing `/app/*` routes remain intact until explicit cutover approval.
