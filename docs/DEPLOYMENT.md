# Deploying Studio (Vercel + Supabase + Gemini, free tiers)

Nothing here creates a paid resource. Do not attach a billing account to the Gemini key unless you
deliberately want paid usage; Studio never enables it.

## 1. Create the Supabase project
1. https://supabase.com/dashboard → New project (Free plan). Pick the region nearest the user. Save the database password somewhere safe.
2. Project Settings → API Keys: copy the **Project URL** and the **publishable key** (`sb_publishable_…`).
   Studio does not need the secret/service-role key — do not put it in Vercel.

## 2. Apply the migrations
Either:
- **SQL editor** (no tools needed): open each file in `supabase/migrations/` in name order, paste, Run. Or
- **Supabase CLI**: `npx supabase login`, `npx supabase link --project-ref <ref>`, `npx supabase db push`.

This creates every table with row-level security, the private `studio` storage bucket (25 MB per file,
images/PDF/text only) and its owner-only policies. Verify: Database → Tables shows RLS **enabled** on all
`public` tables; Storage shows bucket `studio` as **Private**.

## 3. Configure authentication
Authentication → Sign In / Providers:
- **Email**: enabled. **Allow new users to sign up: OFF** (this is what makes the studio invite-only).
- Confirm email: ON. Secure password change: ON. Minimum password length: 10.
Authentication → URL Configuration:
- Site URL: `https://<your-vercel-domain>`
- Redirect URLs: `https://<your-vercel-domain>/auth/callback`, `http://localhost:3000/auth/callback`
For invitation and recovery email to normal app users, configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp).
Supabase's default sender restricts delivery to project team addresses, and new Free projects that use it cannot
[customise their auth templates](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier).
Use SMTP you already have or confirm the sender's free allowance before enabling it.
With custom SMTP, update "Invite user" and "Reset password" to use the token-hash callbacks below.
These callbacks let users open the link on a different device:

```html
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=invite">Accept invitation</a>
<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=recovery">Reset password</a>
```

See the [Supabase email templates documentation](https://supabase.com/docs/guides/auth/auth-email-templates).

## 4. Provision the user (owner-only)
With custom SMTP, Authentication → Users → **Invite user**. The recipient opens the link, sets a password at
`/reset-password`, and lands in `/app`.
For a Free project without SMTP, use administrator-created, confirmed email/password accounts and
share an initial password through an approved secure channel. Have the user change it immediately in Settings.
See [Supabase admin account creation](https://supabase.com/docs/reference/javascript/auth-admin-createuser).
Keep public sign-up disabled in both cases. A profile row is created automatically.
To remove the login itself later: Authentication → Users → … → Delete user (this also deletes all her rows
through `on delete cascade`; empty her storage first from Settings → "Delete all my data", or Storage → studio → her folder).

## 5. Gemini API key (free tier)
1. https://aistudio.google.com/apikey → Create API key (in a Google Cloud project **without** billing).
2. Studio’s primary production model is **Gemini 4 Hydrogen** (`gemini-4-hydrogen`; verified `2026-12-08` via `models.get`: `generateContent`, `countTokens`, `batchGenerateContent`, `1,048,576` input / `65,536` output tokens, `thinking: true`, image input, structured output, and function calling). Check the key’s actual free-tier eligibility, limits, and regional availability in [AI Studio](https://aistudio.google.com/docs/rate-limits) before setting `GEMINI_MODEL=gemini-4-hydrogen`.
3. Review the [Gemini API terms](https://aistudio.google.com/docs/terms). Unpaid processing can involve use for product improvement
   and human review. Use it only for non-confidential content without sensitive or personal data. Studio asks for consent in Settings,
   and the manual Vision workflow remains available with Gemini turned off.

## 6. Deploy to Vercel
1. Push this repository to GitHub (private). Vercel → Add New → Project → import it (framework: Next.js, defaults).
2. Environment variables (Production + Preview):

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key |
| `NEXT_PUBLIC_APP_URL` | `https://<your-vercel-domain>` |
| `GEMINI_API_KEY` | key from step 5 (leave empty to run without AI) |
| `GEMINI_MODEL` | `gemini-4-hydrogen` |
| `AI_RECOGNITION` | `layout` (default), `multipass` or `single` |
| `AI_TIMEOUT_MS` | `45000` |
| `AI_LAYOUT_TIMEOUT_MS` | `180000` (ceiling `220000` for layout recognition) |

3. Coordinate the application deploy with all six pending hosted Supabase migrations (`20261205000027` through `20261208000031`, detailed in Section 8). Studio meters AI usage without daily or session limits; provider quotas still apply. Only **Google Gemini (`gemini-4-hydrogen`)** is permitted in Studio’s production configuration: `src/lib/env.ts` blocks testing-only models such as `gpt-6-luna` outside the isolated local Vitest eval adapter, and `OPENAI_API_KEY` must not be configured in Vercel runtime. Then update Supabase Site URL and Redirect URLs with the final domain. Use Vercel Hobby for personal, non-commercial use.
   The chat route and single-call Vision routes (`/api/vision/edit`, `/refine`, `/resolve`, `/verify`) declare `maxDuration = 60`, while multipass `/api/vision/analyze` declares `maxDuration = 300` (requires Fluid Compute or higher plan limits on Vercel) and caps requests at 4,400,000 bytes against Vercel's standard 4.5 MB limit.
   Original images go directly to Supabase Storage. See [Vercel Hobby](https://vercel.com/docs/plans/hobby) and
   [Function limits](https://vercel.com/docs/functions/limitations).

## 7. Production smoke test (5 minutes)
1. Confirm `GET /api/health` returns `200`, and verify `/about`, `/privacy`, and `/terms` render publicly with complete licensing and provider disclosures.
2. Open `/app` signed out → redirected to `/login`. Try to sign up — there is no sign-up path; invite only.
3. Sign in with an administrator-provisioned user. If custom SMTP is configured, also verify invitation and password-reset delivery to an app user who is outside the project team.
4. Measure → Staircase: 3000 mm floor-to-floor, 150 mm max riser → 20 risers × 150 mm. Switch between Metric (`mm`) and Imperial (`ft-in`) to verify formatted outputs, metric diagram captions, and save to history.
5. Workspace → New project, add a confirmed spec (e.g. floor-to-ceiling height 3.0 m); attach the staircase result.
6. Vision → New session with a floor-plan image, link the project, accept the AI disclosure, Analyse. Confirm the
   ceiling-height question is not asked (it is prefilled from the project). Clarify → Constraints → Prepare → Prompt → Export ZIP.
7. Settings → Export data downloads JSON (including `project_model_revisions`). Sign out.
8. With two disposable users, confirm user B sees none of user A's project data and cannot list or download A's private files.
   Check the signed-out path as well. Confirm the `studio` bucket is private. The dashboard's administrator views do not test RLS.

## 8. Release Candidate Migration, Verification & Rollback Procedure

### Pending Hosted Supabase Migrations (6 Files Exact)
The hosted Supabase baseline predates chat conversations/artifacts; note that two distinct migrations share sequence `000030` on sequential dates (`20261206000030` and `20261207000030`), so the range `27..31` comprises **6** SQL files rather than 5. Before deploying the frozen release candidate to Preview/Production, apply all six in strict monotonic order:
1. `supabase/migrations/20261205000027_chat_conversations_artifacts.sql`
2. `supabase/migrations/20261206000028_ai_thinking_tokens.sql`
3. `supabase/migrations/20261206000029_chat_dedup_cost_and_data_cleanup.sql`
4. `supabase/migrations/20261206000030_atomic_chat_artifact_reply.sql`
5. `supabase/migrations/20261207000030_ai_usage_metering.sql`
6. `supabase/migrations/20261208000031_rpc_idempotency.sql`

### Release Candidate Commit & Deployment Procedure (Owner-Authorised Only)
1. **Commit & tag locally on `poc/architectural-engine`**:
   ```powershell
   git status
   git add -A
   git commit -m "chore(release): freeze Studio RC for January 15 2027"
   git tag -a rc-2026-12-08 -m "Studio Release Candidate (frozen locally)"
   ```
2. **Pre-migration backup & Supabase schema push** (after owner approval): capture a physical Supabase backup/PITR checkpoint, apply the 6 pending migrations above cleanly, and verify `public.ai_requests`, RPCs, RLS, and the `studio` bucket.
3. **Preview deploy -> hosted checks -> Production promotion**: push the authorised branch/tag, deploy Vercel Preview with production environment variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_APP_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-4-hydrogen`, `AI_RECOGNITION=layout`, `AI_TIMEOUT_MS=45000`, `AI_LAYOUT_TIMEOUT_MS=180000`), verify Fluid Compute / `maxDuration = 300`, run hosted `E2E_LIVE=1 E2E_LIVE_ISOLATION=1` and authorised `E2E_GEMINI=1` checks, confirm owner legal sign-off on `/privacy` and `/terms`, then promote to Production and execute Section 7 Smoke Test.

### Mandatory Pre-Migration Backup & Post-Migration Checks
1. **Backup first**: Capture a physical Supabase backup / PITR checkpoint before running `supabase db push` (or applying via Supabase SQL editor).
2. **Verify `public.ai_requests` & RPC signatures**:
   - Confirm columns `attempt_id`, `completed_token_hash`, `thinking_tokens`, `request_type`, and `estimated_cost_usd` exist on `public.ai_requests`.
   - Confirm `reserve_chat_request`, `reserve_vision_request`, `finish_vision_request` (with `p_idempotent`), and `save_chat_artifact_reply` are present in `pg_proc` and `guard_ai_request` trigger is active.
   - Confirm `ai_requests` RLS, `chat_conversations` / `chat_artifacts` RLS, and private `studio` Storage bucket policies remain enforced.
3. **Vercel Preview → Production Rollout**:
   - Verify Fluid Compute / plan limits support `maxDuration = 300` on `/api/vision/analyze` (alongside `AI_LAYOUT_TIMEOUT_MS` default `180000`, cap `220000`) and `maxDuration = 60` on `/api/chat` and `/api/vision/{edit,refine,resolve,verify}`.
   - Deploy Preview build, confirm clean runtime logs with live Gemini credentials and hosted Supabase, then promote to Production.
4. **Non-Destructive Rollback Procedure**:
   - Roll back application deployment immediately via Vercel instant rollback to the prior production deployment if runtime regressions occur.
   - Schema changes from `20261205000027` through `20261208000031` are additive (`attempt_id`, `completed_token_hash`, `thinking_tokens`, RPC overload/parameter defaults); prefer non-destructive forward-fix SQL migrations over destructive `DROP` statements to preserve user conversations, artifacts, and `ai_requests` ledger rows. If a full database revert is required, restore from the pre-migration Supabase snapshot.

## Local development
```
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000
npm test                     # unit + database policy tests (PGlite, no Docker needed)
npm run build
npm run test:e2e            # isolated synthetic browser suite
```

After the local validation gate passes, set `E2E_LIVE=1`, `E2E_TEST_EMAIL` and `E2E_TEST_PASSWORD` to run authenticated journeys against a
dedicated Supabase test project with an invited disposable user. Use synthetic drawings and explicitly opt in
to the Gemini test with `E2E_GEMINI=1`. Use `npm run test:e2e -- --workers=1` for live runs. The three viewport
journeys normally use nine Gemini requests in total, with possible additional retries. Confirm the project's quota before running all three.
Leave production user credentials out of the Playwright environment.
For the two-account live isolation check, add `E2E_TEST_SECOND_EMAIL`, `E2E_TEST_SECOND_PASSWORD` and
`E2E_LIVE_ISOLATION=1`. Use distinct randomly generated passwords and a dedicated test project.
Provision both users through Supabase Auth and keep their credentials outside application source and Vercel runtime configuration.

On a Windows sandbox that blocks Turbopack's loader loopback, set `STUDIO_K_LOCAL_BUILD=1` only for the local build.
This opts into the installed Next.js worker-thread runtime and serial prerendering. The default Node.js 24 build uses child processes because Next.js documents a worker teardown risk.
Studio uses Newsreader or Hanken Grotesk if present on the viewer's device, with Georgia and system sans-serif fallbacks. The build makes no font network requests.
