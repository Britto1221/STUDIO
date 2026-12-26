# STUDIO — MULTI-WORKFLOW TEST REPORT

## 1. Executed End-to-End Journeys (`tests/e2e/studio-complete-workflows.spec.ts`)
- **Authentication:** Unauthenticated `/app` and `/c/new` redirect to `/login`; invalid credentials stay on `/login`; valid Supabase login succeeds in `1230 ms` (`STUDIO_COMPLETE_WORKFLOWS_LOGIN_MS=1230`); logout clears session and re-protects `/c/new`.
- **Multi-Conversation & Model Preferences:** Created two independent conversations in `/c/new`, switched model to `Opus 5.6`, renamed Conversation 1 to `"Courtyard Residence"`, switched to Conversation 2 and back, reloaded, and verified persistence.
- **Projects, Measure, Vision & Artifacts:** Created `"Courtyard Villa Studio"` project and verified reload persistence; opened Measure calculator and verified numeric input; verified Vision, Artifacts, Settings, and Search pages.
- **Blocked:** Live OpenRouter inference, remote Supabase migration verification, and Railway staging remain blocked on external credentials.
