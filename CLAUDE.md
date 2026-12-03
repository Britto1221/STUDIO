@AGENTS.md

# Studio K — working rules

Private architecture workspace for one B.Arch student. Four modules: Studio (dashboard/auth),
Measure (calculators), Workspace (projects), Vision (architecture-aware prompt + base-image prep).

## Stack
Next.js 16 App Router (`src/proxy.ts`, not middleware), React 19, TS strict, Tailwind v4 (tokens in
`src/app/globals.css`), Supabase (`@supabase/ssr`), `@google/genai`, Zod 4, Konva, Three.js, Vitest, Playwright.
Read `node_modules/next/dist/docs/` before using an unfamiliar Next API.

## Rules
- Simplest thing that fully works (ponytail). No new dependencies without a clear need.
- Every server entry point (page, action, route handler) calls `requireUser()` / `currentUser()`; RLS is the second wall, not the only one.
- Never use a service-role key. Gemini key is server-only (`src/lib/gemini`, `import "server-only"`).
- Parse every AI output and every `vision_sessions.state` read with `src/lib/vision/schemas.ts`.
- Calculations, image processing, geometry and exports are deterministic code — never Gemini.
- Confirmed project specs are authoritative; AI output never overwrites them (DB trigger enforces too).
- No fake data, placeholder buttons, invented building codes or claims that constraints are guaranteed.
- UI: use semantic colour tokens (`bg-canvas`, `bg-raised`, `text-ink`, `text-ink-muted`, `border-line`, `bg-accent`, `text-clay`) and components in `src/components/ui`. Display font `font-display` for page titles only. Tabular figures: `num` class.
- Motion: 150–250 ms, `ease-[var(--ease-out)]`, only in response to user action; reduced motion is handled globally.

## Commands
`npm run dev` · `npm run typecheck` · `npm run lint` · `npm test` · `npm run test:e2e` · `npm run build`

## Docs
`docs/ARCHITECTURE.md` (routes, data, security), `docs/AI-CONTRACTS.md` (Vision pipeline),
`docs/IMPLEMENTATION.md` (file ownership), `docs/PROGRESS.md` (checkpoints), `docs/DEPLOYMENT.md`.
