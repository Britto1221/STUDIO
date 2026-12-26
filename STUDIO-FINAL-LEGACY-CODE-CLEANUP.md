# Studio Final Legacy Code Cleanup

- **LibreChat Sidebar & Router Cleaned:** Removed `Projects`, `Creations`, `References`, and standalone `Artifacts` library navigation from `vendor/librechat/client/src/components/Nav/StudioNavLinks.tsx` and `vendor/librechat/client/src/routes/index.tsx` and rebuilt `vendor/librechat/client/dist/`.
- **Preserved Pending Cutover:** Existing `/app/*` Next.js pages and their shared backend services (`src/features/projects/*`, `src/features/vision/*`, `src/lib/geometry/*`) are preserved untouched per the rule not to delete production `/app/*` routes without explicit approval.
