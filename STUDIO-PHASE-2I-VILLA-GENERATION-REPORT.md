# Studio — Phase 2I: Villa Generation Report

## Live Architectural Villa Generation
- **Model:** `nvidia/nemotron-3.5-super-vl:free` (`Nemotron 3.5 Super VL`)
- **Live Vitest Verification (`phase2h1-live-openrouter.test.ts` Test 2):**
  - Latency: `60,511 ms`
  - Usage: `prompt_tokens: 1923`, `completion_tokens: 1898`, `total_tokens: 3821`, `cost: 0`
  - Output: Validated `ScenePlan` (`objects=3`) -> `assembleManifestFromPlan()` (`assets=3`) -> Refinement (`PHASE2H1_REFINE_OK objects=3`).
- **Browser Chromium WebGL Verification (`phase2i-live-validation.spec.ts`):**
  - Generated `v1` villa, refined to `v2` (`#1c2228`), rendered via `UnifiedWebGLRenderer` (`data-rendered="true"`), and captured `test-results/phase2i/live-villa-webgl-v2.png`.
  - Visual inspection confirmed 2-story residential massing, flat roof with dark charcoal parapet, upper terrace, framed windows, entrance canopy, and trees with zero clipping or missing geometry.
