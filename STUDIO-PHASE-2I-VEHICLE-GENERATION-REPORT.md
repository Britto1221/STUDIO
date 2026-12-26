# Studio — Phase 2I: Vehicle Generation Report

## Live Sports Coupe Generation
- **Model:** `nvidia/nemotron-3.5-super-vl:free` (`Nemotron 3.5 Super VL`)
- **Live Vitest Verification (`phase2h1-live-openrouter.test.ts` Test 3):**
  - Latency: `9,830 ms`
  - Output: Validated `ScenePlan` (`objects=1`) -> `assembleManifestFromPlan()` (`assets=1`).
- **Browser Chromium WebGL Verification (`phase2i-live-validation.spec.ts`):**
  - Generated sports coupe in a fresh conversation, opened in `/c/artifacts/:id`, verified `data-rendered="true"`, and captured `test-results/phase2i/live-vehicle-webgl.png`.
  - Visual inspection confirmed aerodynamic body, cabin glazing, wheels/tires, headlights, and side mirrors rendered cleanly in Chromium WebGL.
