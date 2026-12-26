# Studio Final Dependency Cleanup Report

**Packages Removed:** `0`  
**Status:** **Verified offline (`package.json` audit + `tsc` + `next build` in Playwright)**

## Findings
- All `30` runtime `dependencies` in `package.json` remain actively imported while `/app/*` is preserved:
  - **Required (Active Core & 3D Engine):** `next`, `react`, `react-dom`, `zod`, `lucide-react`, `server-only`, `@supabase/supabase-js`, `@supabase/ssr`, `clsx`, `tailwind-merge`, `class-variance-authority`, `three`, `sharp`, `polygon-clipping`, `three-mesh-bvh`, `three-gpu-pathtracer`.
  - **Legacy (`/app/*`-only, safe to remove AFTER `/app/*` cutover):** `@pascal-app/core`, `@pascal-app/nodes`, `@pascal-app/viewer`, `@techstark/opencv-js`, `@google/genai`, `@huggingface/transformers`, `@react-three/fiber`, `@react-three/drei`, `cmdk`, `idb`, `sonner`, `jspdf`, `jszip`, `html2canvas`.
- Removing any `LEGACY` package before `/app/*` cutover would break `next build` (verified via Next.js webpack trace during Playwright runs).
