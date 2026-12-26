# STUDIO — LIBRECHAT SECURITY ASSESSMENT

- **API-Key Confidentiality:** User BYOK keys remain server-side in LibreChat (`CREDS_KEY`/`CREDS_IV`) and are never exposed to browser code or Studio logs.
- **User & Artifact Isolation:** `routeLibreChatToStudio()` rejects empty/unauthenticated `userId` (`INVALID_REQUEST`); Studio's Supabase RLS and `requireUser()` enforce ownership on `artifacts`, `conversations`, and `projects`.
- **Target Validation:** `targetArtifactId` is required for `MODIFY_ARTIFACT`; no silent fallback to another user's or conversation's artifact.
