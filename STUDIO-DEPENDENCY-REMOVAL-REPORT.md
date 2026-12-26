# Studio Dependency Removal Report

- **Packages Removed:** `0`
- **Rationale:** All 30 runtime `dependencies` in `package.json` are actively imported by either the shared 3D/architectural backend, Supabase auth/persistence, or the preserved `/app/*` Next.js routes (`next build` verified cleanly in Playwright `task-5319`).
- **Post-Cutover Candidates:** Once `/app/*` is formally retired, packages exclusive to legacy `/app/*` workflows (`@pascal-app/*`, `@techstark/opencv-js`, `cmdk`, `idb`, `sonner`, `jspdf`, `jszip`, `html2canvas`, `@react-three/fiber`, `@react-three/drei`) can be safely removed without breaking `/c/*` or `/api/*`.
