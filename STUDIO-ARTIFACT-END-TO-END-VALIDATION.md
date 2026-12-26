# Studio Artifact End-to-End Validation

**Status:** **Verified live (`phase2i-live-validation.spec.ts`: `EXIT_PW_2I=0`, `studio-responsive-and-viewer.spec.ts`: `EXIT_PW_7V=0`)**

## Verified Flow
`User prompt → LibreChat → Studio coordinator → OpenRouter → ScenePlan → SceneManifest → Geometry builder → Validation → UnifiedWebGLRenderer → Artifact persistence → Artifact card → Dedicated 7-view viewer`

- **Architecture & Vehicle Generation:** Both Villa and Sports Coupe generated live via OpenRouter, rendered in Chromium WebGL (`data-rendered="true"`), and persisted to Supabase.
- **All 7 Presentation Views:** Verified `3D`, `Front`, `Side`, `Plan`, `Section`, `Rooms`, and `Details` (`details-panel`) plus back-to-chat navigation (`studio-responsive-and-viewer.spec.ts`, `EXIT_PW_7V=0`).
- **Conversational Refinement & Revisions:** Verified `v1 -> v2` refinement, `v1` switching (`data-paint-hex="#4a5568"`), and reload persistence (`data-status="ready"`).
