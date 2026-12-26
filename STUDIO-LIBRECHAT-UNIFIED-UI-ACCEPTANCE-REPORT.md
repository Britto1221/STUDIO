# Studio — LibreChat Unified UI Acceptance Report

**Status: PASS (Ready for `/c/*` preview; `/app` intentionally preserved on `LibreChatStudioShell` pending explicit cutover approval)**

## Acceptance Criteria Verification

- **Complete LibreChat-based Studio UI:** Verified at `/c/new` with Studio branding, collapsible desktop sidebar, and all 7 destinations (`Chat`, `Search`, `Projects`, `Artifacts`, `Creations`, `References`, `Settings`).
- **Chat + Artifact Preview + Viewer:** Verified submitting a villa prompt in LibreChat, receiving the streamed response, clicking `[data-testid="chat-artifact-preview-card"]`, and inspecting `3D`, `Plan`, and `Section` views inside `/c/artifacts/:id`.
- **Projects:** Verified creating `"Courtyard Villa Project"` inside `/c/projects`, opening `/c/projects/:id`, and reload persistence.
- **Creations & References:** Verified `/c/creations` and `/c/references` render Studio's saved deliverables and BIM rules/blueprints.
- **Settings:** Verified saving Global model preference (`Opus 5.6`) via `/c/settings` and `/api/librechat-fe/preferences`.
- **Mobile & Desktop Layouts:** Verified zero horizontal overflow and mobile bottom navigation (`Chat`, `Projects`, `Artifacts`) at `390×844` and desktop sidebar layout at `1280×800`.
- **Screenshots (`test-results/librechat-unified-ui/`):**
  - `desktop-chat-artifact.png`
  - `desktop-artifact-viewer.png`
  - `desktop-projects.png`
  - `desktop-settings.png`
  - `mobile-chat.png`
  - `mobile-projects.png`
  - `mobile-artifacts.png`

## Notes & Blockers
- Synthetic E2E validates the full LibreChat + Next.js + Supabase store pipeline offline; live OpenRouter/Anthropic inference remains separate from offline E2E (`phase2h1-live-openrouter.test.ts` skipped when offline).
- Production `/app` remains on `LibreChatStudioShell` per Section 10 production safety requirements.
