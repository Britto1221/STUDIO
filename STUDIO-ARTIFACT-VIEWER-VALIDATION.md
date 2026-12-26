# Studio Artifact Viewer Validation

**Status:** **Verified live (`phase2i-live-validation.spec.ts` + `studio-responsive-and-viewer.spec.ts`) + Verified offline (`architectural-presentation.test.ts`: `3/3`)**

## Verified Capabilities
- **All 7 Architectural Views in Real Browser (`studio-responsive-and-viewer.spec.ts` Test 2 — `EXIT_PW_7V=0`):**
  - Generated a live 2-storey residential building via OpenRouter, opened `/c/artifacts/[id]` -> `/embed/artifacts/[id]`, verified `data-rendered="true"`, clicked all 6 `role="tab"` views (`3D`, `Front`, `Side`, `Plan`, `Section`, `Rooms`) + `Details` button, verified `details-panel` visibility, and navigated back to the originating conversation.
- **Live WebGL, Revisioning & Reload Persistence (`phase2i-live-validation.spec.ts` — `EXIT_PW_2I=0`):**
  - Verified `v2 -> v1` revision switching (`data-paint-hex="#4a5568"`) and page reload (`data-status="ready"`).
