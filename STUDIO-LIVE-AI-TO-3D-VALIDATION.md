# Studio Live AI-to-3D Validation

**Status:** **Verified live (`EXIT_PW_2I=0`)**

## End-to-End Flow Verified
`User prompt → LibreChat → Studio coordinator → OpenRouter → ScenePlan → SceneManifest → Geometry assembly → UnifiedWebGLRenderer → Artifact persistence → Artifact card → Artifact viewer`

- **Test A (Architecture — Modern Villa):** `tests/e2e/phase2i-live-validation.spec.ts` submitted a modern architectural villa prompt in `/c/new` using `Nemotron 3.5 Super VL`, generated a real artifact card, opened `/c/artifacts/[id]`, and verified `data-rendered="true"` in Chromium WebGL.
- **Test B (General-Purpose 3D — Sports Coupe):** Generated a sports coupe in a fresh conversation, opened the artifact viewer, and verified `data-rendered="true"` in Chromium WebGL.
- **Test C (Refinement & Revisioning):** Refined the villa (`v1 -> v2`), verified both cards in chat, switched back to `v1` (`data-paint-hex="#4a5568"`), and reloaded the page (`data-status="ready"`).
- **Offline Multi-Category & Geometry Verification:** `tests/unit/3d-engine/phase44-multi-category.test.ts` (`2/2` passed), `tests/unit/3d-engine/general-vehicle-generation.test.ts` (`2/2` passed), and `tests/unit/3d-engine/phase26-consecutive-revisions.test.ts` (`1/1` passed).
