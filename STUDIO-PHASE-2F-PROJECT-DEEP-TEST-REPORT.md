# STUDIO — PHASE 2F PROJECT DEEP TEST REPORT

## 1. Execution Environment
- Isolated PGlite Supabase + Next.js production build (`tests/e2e/phase2f-cross-module-qa.spec.ts`, `tests/e2e/studio-complete-workflows.spec.ts`).

## 2. Verified Capabilities
- **Create & Persist:** Created `"Phase 2F Residence"` and `"Courtyard Villa Studio"`, verified direct navigation to `/app/projects/<uuid>` and persistence across full browser reloads.
- **Detail Panels:** Verified `Overview`, `Tasks`, `Files`, `Specifications`, `Feedback`, `Notes`, `Properties`, `Upcoming tasks`, `Calculator results`, `Vision sessions`, and `Start project chat` (`test-results/phase2f-qa/project-detail.png`).
- **Isolation:** Cross-user isolation enforced via Supabase RLS (verified in PGlite `phase2d2-durable-preferences.test.ts`).
- **Remote Live Supabase:** Blocked (pending remote migration `20261210000035_model_preferences.sql`).
