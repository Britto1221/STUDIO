# Studio — LibreChat-Only Frontend Migration & Measure Module Removal

Date: 2026-12-31  
Branch / HEAD: `poc/architectural-engine` @ `e17d230` (dirty working tree preserved)

---

## 1. Architecture Transition

- **Previous**: `/app` redirected to `/librechat-app/`, while `/app/layout.tsx` still rendered the competing native Studio `<AppShell>` (sidebar + mobile bottom nav) over duplicate native workspace pages (`/app/projects`, `/app/artifacts`, `/app/creations`, `/app/references`, `/app/search`, `/app/memory`, `/app/settings`, `/app/archived`, `/app/architecture-lab`, `/app/measure`, `/app/measure/[calculator]`).
- **New**:
  - `src/app/app/layout.tsx` is now a **shell-free pass-through** (`await requireUser(); return <>{children}</>;`). Zero competing native Studio sidebar, header, or mobile bottom navigation.
  - `/` → authenticates and redirects to `/app`.
  - `/app` → authenticates and redirects directly to standalone official LibreChat SPA at `/librechat-app/` (no iframe, no outer Studio shell).
  - `/app/artifacts/[id]` (and `/embed/artifacts/[id]`) preserved so artifact cards inside LibreChat open cleanly.
  - `/admin` and `/admin/login` Personal Control Centre preserved completely intact and isolated.

---

## 2. Measure Module Removal

### Removed Files
- `src/app/app/measure/page.tsx`
- `src/app/app/measure/[calculator]/page.tsx`
- `src/features/calculators/catalogue.tsx`
- `src/features/calculators/workbench.tsx`
- `tests/unit/calc/workbench.test.tsx`

### Cleaned References
- `src/components/shell/command-palette.tsx` — removed Calculators group & `/app/measure` imports.
- `src/features/calculators/actions.ts` — removed `/app/measure` `revalidatePath` calls.
- `src/app/app/projects/[id]/page.tsx` — replaced dead `/app/measure/...` link with plain summary row.
- **Verification**: `REMAINING_MEASURE_REFS=0` across `src/`.

### Preserved Backend Math Utilities
- `src/features/calculators/registry.ts` and underlying math functions were **preserved** because `src/lib/chat/calc-runner.ts` imports them for AI chat tool calculations.

---

## 3. Retired Duplicate Native `/app/*` Entry Routes

Each duplicate native frontend entry route now enforces `await requireUser()` and redirects directly to `/app` (LibreChat) so users can never accidentally land on a competing frontend or hit a broken bookmark:

- `/app/projects` → `/app`
- `/app/artifacts` → `/app`
- `/app/creations` → `/app`
- `/app/references` → `/app`
- `/app/search` → `/app`
- `/app/memory` → `/app`
- `/app/settings` → `/app`
- `/app/archived` → `/app`
- `/app/architecture-lab` → `/app`

---

## 4. Preserved Studio Backend Systems

All authoritative backend infrastructure remains 100% intact behind LibreChat:

- `src/lib/chat/execution-contract.ts`, `turn-executor.ts`, `turn-tools.ts`, `calc-runner.ts`, `system-prompts.ts`, `prompt-inspector.ts`
- `src/features/librechat-integration/completions-handler.ts` & `/api/librechat-fe/**`
- Provider routing: Gemini A/B/C, Groq, NVIDIA NIM, OpenRouter
- Three-layer Memory Engine & conversation isolation (`src/lib/memory/conversation-memory.ts`, `store.ts`)
- Universal Architecture 3D Engine & offline WebGL artifact viewers (`public/artifacts/**`)
- Vision pipeline & Supabase Auth / RLS / migrations
- `/admin` Personal Control Centre & atomic PostgreSQL RPC migration (`20261231000045`)

---

## 5. Verification Results

- **`REMAINING_MEASURE_REFS=0`** across `src/`
- **Vitest**: **`6/6` files, `22/22` tests passed** (`3.25s`):
  - `tests/unit/ui/single-frontend.test.ts` (`3/3`)
  - `tests/unit/admin/control-centre.test.ts` (`6/6`)
  - `tests/unit/chat/studio-personality.test.ts` (`3/3`)
  - `tests/unit/chat/prompt-compiler-and-inspector.test.ts` (`3/3`)
  - `tests/unit/memory/conversation-memory-isolation.test.ts` (`4/4`)
  - `tests/unit/3d-engine/phase2f-measure-accuracy.test.ts` (`3/3`)
- **ESLint**: **`0` errors** (`EXIT_ESLINT=0`)
- **TypeScript**: `npx next typegen` (`0` errors) + `npx tsc --noEmit` (**`0` errors**, `EXIT_TSC=0`)
- **Production Build**: **`next build --webpack` PASSED (`73/73` static/dynamic routes generated in `3.7s`, `EXIT_BUILD=0`)** — zero `/app/measure` routes remain in build output.

---

## 6. Remaining Gaps

- Project sub-routes (`/app/projects/[id]/*`) and Vision sub-routes remain preserved at their deep URLs while their top-level listing pages redirect to LibreChat, pending future LibreChat-native extension triggers.
- Hosted Supabase migration `20261231000045` and `STUDIO_ADMIN_EMAIL`/`STUDIO_ADMIN_PASSWORD` remain pending explicit hosted deployment approval.
