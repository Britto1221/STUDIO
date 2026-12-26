# Studio — Phase 2I: Final Acceptance Report

**Verdict: CONDITIONAL PASS**

## Passed Live & Browser Verification
- **Live OpenRouter Streaming & Cancellation:** Verified against `nvidia/nemotron-3.5-super-vl:free` (`1,429 ms`).
- **Live Villa & Sports Coupe `ScenePlan` + `SceneManifest`:** Verified against `nvidia/nemotron-3.5-super-vl:free` (`60,511 ms` villa + refinement; `9,830 ms` vehicle).
- **Chromium WebGL Rendering, Revisions & Reload Persistence:** Verified in `tests/e2e/phase2i-live-validation.spec.ts` (`EXIT_PW=0`), with rendered screenshots `test-results/phase2i/live-villa-webgl-v2.png` and `test-results/phase2i/live-vehicle-webgl.png`.
- **Static & Offline Regression:** `EXIT_TSC=0`, `EXIT_ESLINT=0`, `EXIT_VITEST=0` (`33 passed | 1 skipped (34)`).

## Externally Blocked Items (Reason for CONDITIONAL PASS)
1. **Live Vision Image Input:** Upstream Nvidia returned **HTTP 503** (`content safety screening is temporarily unavailable`).
2. **Remote Supabase CLI / Migration Verification:** Missing `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ACCESS_TOKEN`.
3. **Railway Staging/Deployment Validation:** `railway whoami` returned `Unauthorized` (`EXIT_RAILWAY=1`).
