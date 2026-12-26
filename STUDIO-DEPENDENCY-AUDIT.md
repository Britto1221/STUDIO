# Studio Dependency Audit

**Source:** `package.json` (30 runtime `dependencies`, 15 `devDependencies`)  
**Methodology:** Cross-referenced all 30 root runtime dependencies against `src/`, `tests/`, and `next.config.ts`.

## Classification Summary
Every runtime dependency in root `package.json` currently has active references in the repository:
- **Core Runtime & UI:** `next` (983), `react` (139), `react-dom` (1), `zod` (111), `lucide-react` (36), `server-only` (32), `@supabase/supabase-js` (25), `@supabase/ssr` (3), `clsx` (2), `tailwind-merge` (1), `class-variance-authority` (1), `sonner` (8), `cmdk` (2).
- **3D & Architectural Geometry Engine:** `three` (1178), `sharp` (123), `polygon-clipping` (15), `three-mesh-bvh` (8), `three-gpu-pathtracer` (5), `@pascal-app/core` (9), `@pascal-app/nodes` (3), `@pascal-app/viewer` (3), `@react-three/fiber` (2), `@react-three/drei` (2).
- **Legacy `/app/*` & Supporting Features:** `@google/genai` (14), `@techstark/opencv-js` (12), `jspdf` (9), `idb` (6), `jszip` (6), `html2canvas` (3), `@huggingface/transformers` (2).

## Policy Decision
Because `/app/*` routes (`/app/architecture-lab`, `/app/projects`, `/app/creations`, `/app/vision`, and `AppShell`) are preserved until explicit cutover approval, **no packages are safe to uninstall prematurely**. Legacy `/app/*`-only packages are marked `LEGACY` for post-cutover cleanup.
