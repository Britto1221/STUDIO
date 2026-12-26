# Studio — Personalized Welcome Restoration Report

## Root Cause Identified

1. `vendor/librechat/client/src/components/Chat/Landing.tsx` in LibreChat v0.7.7 fell back to `localize('com_nav_welcome_message')` (`"How can I help you today?"`) when `customWelcome` was unset.
2. `src/app/api/librechat-fe/user/route.ts` returned `user.email` instead of the user's `profiles.display_name`.

## Fix Implemented

- **`src/app/api/librechat-fe/user/route.ts`:**
  - Queries `profiles.display_name` (guarded with `typeof supabase?.from === "function"` for unit-test mocks) and falls back to email local-part or `"Studio User"`.
- **`src/app/api/librechat-fe/config/route.ts`:**
  - Removed hardcoded `customWelcome` override.
- **`vendor/librechat/client/src/components/Chat/Landing.tsx`:**
  - Computes `Good morning` / `Good afternoon` / `Good evening` from `new Date().getHours()` combined with `user?.name || user?.username` from `useAuthContext()`.

## Verification
Verified in Playwright (`tests/e2e/librechat-reference-video.spec.ts`):
- Desktop (`1440×900`) and Mobile (`390×844`, `430×932`) render `"Good evening, Zuhaira"` (`desktop-1440-welcome.png`, `mobile-390-drawer-closed.png`), not `"How can I help you today?"` or `"Welcome to Studio"`.
