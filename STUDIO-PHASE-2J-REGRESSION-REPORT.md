# STUDIO — PHASE 2J REGRESSION REPORT

## 1. Verified Regression Commands
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint tests/unit/3d-engine/phase2j-reliability.test.ts`: `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` (**32 test files passed | 1 skipped (`phase2h1-live-openrouter.test.ts`), 70 passed | 4 skipped**).
- **Previously Verified on Unchanged Production Build (Phase 2I):** `tests/e2e/phase2i-live-chat-to-artifact.spec.ts` (`EXIT_PW=0`, 1 passed against live OpenRouter `nvidia/nemotron-3.5-super-vl:free`), `phase2h2-live-webgl.spec.ts` (`EXIT_PW=0`, 1 passed), `phase2g-ai-to-3d.spec.ts` (`EXIT_PW=0`, 1 passed).
