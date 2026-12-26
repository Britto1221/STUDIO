# Architecture

One Next.js application on Vercel, backed by one Supabase project. No other servers.

```
Browser ──(publishable key, RLS)──────────────► Supabase Postgres + Storage
   │  originals uploaded directly to Storage
   │
   └─► Next.js (Vercel)
         ├─ proxy.ts           session refresh, /app redirect (convenience only)
         ├─ Server Components  requireUser() + RLS-scoped queries
         ├─ Server Actions     mutations, Zod-validated
         └─ /api/vision/*      Gemini calls (server-only key), budgets, cache
```

## Routes
| Route | Purpose |
|---|---|
| `/login`, `/reset-password`, `/auth/callback` | Invite-only auth, password recovery |
| `/app` | Conversation and architectural artifacts |
| `/app/measure`, `/app/measure/[calculator]` | Calculator directory and calculators |
| `/app/projects`, `/app/projects/[id]` (+ `/files`, `/specifications`, `/feedback`) | Workspace |
| `/app/vision`, `/app/vision/[sessionId]` | Vision sessions |
| `/app/settings` | Profile, theme, units, AI consent, export, deletion |
| `/api/vision/analyze`, `/resolve`, `/refine`, `/verify` | Gemini calls |
| `/api/account/export` | JSON export of all of the user's rows |

See [architectural modelling and visualisation](ARCHITECTURAL-MODELLING.md) for the editable geometry, tool and renderer boundaries.

## Source layout
```
src/app/            routes only (thin)
src/components/ui   shared primitives; src/components/shell app chrome
src/features/<x>/   feature UI, server actions, queries
src/lib/supabase    server/browser clients
src/lib/gemini      Gemini client, budgets, prompts (server-only)
src/lib/vision      schemas, question logic, prompt compiler, package export (shared, pure)
src/lib/calc        calculator maths (pure, unit-tested)
src/lib/image-processing, src/lib/geometry   browser-side processing (pure where possible)
src/types/db.ts     row types (hand-maintained with migrations)
supabase/migrations SQL
```

## Data model (supabase/migrations/20261203000001_init.sql)
- `profiles` (preferences, AI consent, storage usage)
- `projects` → `project_tasks`, `project_milestones`, `project_files`, `project_notes` (with private revisions), `project_feedback`, `project_specs`
- `calculator_entries` (history; optional `project_id` attaches a result to a project), `calculator_favourites`
- `vision_sessions` (`state` JSONB validated by `SessionState`) → `vision_assets`, `vision_prompt_versions`, `vision_verifications`
- `ai_requests` (budget ledger + per-user cache of validated responses; no prompts or images stored)

Ownership: every row has `user_id`; children reference parents by composite `(id, user_id)` FK so a
child can never point at another user's parent. RLS owner-only policies on every table.
`project_specs` trigger blocks downgrading a confirmed fact.

## Storage
Private bucket `studio`, 25 MB per object, PNG/JPEG/WebP/PDF/text only. Paths:
`<user_id>/projects/<project_id>/<uuid>-<safe-name>` and `<user_id>/vision/<session_id>/<role>-<uuid>.<ext>`.
Policies require the first path segment to equal `auth.uid()`. Downloads use short-lived signed URLs (≤ 10 min).
Project and session deletion removes the scoped storage objects, then deletes the database row. A Storage API error is reported before deleting its database record. Storage and database operations use different APIs, so a partial deletion can require a retry.

## Security
- Auth checked server-side in every page/action/route; RLS second; storage policies third.
- Public sign-up disabled in Supabase; accounts are invited by the owner (docs/DEPLOYMENT.md).
- CSP, HSTS, frame-ancestors none, nosniff (next.config.ts).
- Uploads: MIME allowlist + magic-byte check (`src/lib/security/file-signature.ts`) + size limit.
- Gemini: key server-only; input images are re-encoded analysis copies; instructions inside images are treated as data
  (system prompt + `ignoredInstructions` field); outputs are Zod-validated before storage or rendering; the dynamic
  question UI renders only allow-listed control types — no model HTML/JS is ever executed.
- No developer back door: no service-role key in the app, no admin routes, no analytics on content.
