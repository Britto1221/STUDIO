# Studio — Final Functional Acceptance

**Verdict: CONDITIONAL PASS (Offline/Synthetic Acceptance Complete; Live External AI & Vision Inference Excluded)**

## Passed Workflows & Checks
- **Auth & Security:** 401 unauthorized rejection, login, session persistence, RLS-scoped APIs (`EXIT_PW=0`).
- **Chat, Model Selection, AI-to-3D & Refinement (Workflows A, C, D):** Verified end-to-end in synthetic Studio + LibreChat (`EXIT_PW=0`) and 33 offline Vitest suites (`EXIT_VITEST=0`).
- **Projects CRUD (Workflow B):** Verified Create, List, Open, Rename, Edit Description, Delete with confirmation, and reload persistence (`EXIT_PW=0`).
- **Creations, References, Search, Settings, Measure & Error States (Workflows E, G):** Verified kind filter, BIM catalog, conversation search, theme/profile/model preference persistence, Browser Back/Forward, 404 artifact handling, and mobile `390×844` navigation (`EXIT_PW=0`).
- **Build & Static Checks:** `EXIT_LC_BUILD=0`, `EXIT_TSC=0`, `EXIT_ESLINT=0`.

## Blocked / Offline-Skipped Scope
- **Live OpenRouter / Vision Inference (Workflow F):** `tests/unit/3d-engine/phase2h1-live-openrouter.test.ts` (4 tests) was skipped in offline mode to avoid external spend/rate limits; live external provider inference is not claimed as part of this offline acceptance run.
