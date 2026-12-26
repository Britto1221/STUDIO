# STUDIO — LIBRECHAT PHASE 2D E2E TEST REPORT

## 1. Automated Verification Commands & Results
1. **TypeScript (`npx tsc --noEmit`)**: `EXIT_TSC=0`
2. **ESLint (`npx eslint ...` on all Phase 2D changed/added files)**: `EXIT_ESLINT=0`
3. **3D-Engine & LibreChat Regression Suite (`npx vitest run tests/unit/3d-engine`)**: `EXIT_VITEST=0` — **28 test files passed, 61 tests passed, 0 failed, 0 skipped**.
4. **Production Next.js Build + Playwright E2E (`npx playwright test tests/e2e/phase2d-librechat-upstream.spec.ts --project=desktop --project=mobile`)**: `EXIT_PW=0` — **2 passed (desktop + mobile), 0 failed, 0 skipped**.

## 2. E2E Coverage Matrix (`tests/e2e/phase2d-librechat-upstream.spec.ts`)
- **Test A (Authentication):** Unauthenticated `/c/new` redirects to `/login?next=%2Fc%2Fnew`; unauthenticated `/api/user`, `/api/auth/refresh`, `/api/convos`, `/api/ask/openAI/abort` return `401`. Authenticated Supabase user loads upstream LibreChat `v0.7.7` at `/c/new`.
- **Test B & C (New Conversation & Streaming):** Submitting `"Create a contemporary architectural pavilion"` creates a canonical Supabase conversation (`/c/<uuid>`), renders `"Prepared architecture artifact ..."` with `"Open Artifact"` link, and `/api/models` returns all 5 Studio models (`Luna 6`, `Sol 6.2`, `Sonnet 5.6`, `Opus 5.6`, `Haiku 5.6`).
- **Test D (Persistence & Reload):** `/api/messages/<uuid>` confirms 1 user message + 1 assistant message; browser reload restores the same conversation ID and message history.
- **Test G (Conversation Management):** Renaming to `"Pavilion Renamed"` persists across reload in both sidebar/header and `/api/convos/<uuid>`.
- **Test H (Security):** Invalid UUIDs return `400`; missing/foreign UUIDs return `404`.
- **Test I (Responsive UI):** Desktop (`1280x720`) and mobile (`Pixel 7`) pass with zero horizontal overflow and zero `pageerror` exceptions. Screenshots saved under `test-results/phase2d-upstream/`.
- **Simulated vs Live Boundary:** Deterministic local coordinator/mock boundary used; live OpenRouter inference was **not** tested (`OPENROUTER_API_KEY` absent).
