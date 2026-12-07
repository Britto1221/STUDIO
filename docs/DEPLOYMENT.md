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
2. The example uses [Gemini 3.5 Flash-Lite](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite),
   which supports image input and structured output. Check the key's actual free-tier eligibility, limits, and regional availability
   in [AI Studio](https://aistudio.google.com/docs/rate-limits) before setting `GEMINI_MODEL`.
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
| `GEMINI_MODEL` | model id from step 5 |
| `AI_RECOGNITION` | `layout` (default), `multipass` or `single` |
| `AI_TIMEOUT_MS` | `45000` |

3. Coordinate the application deploy with the reviewed `20261207000030_ai_usage_metering.sql` migration. Studio meters AI usage without daily or session limits; provider quotas still apply. Then update Supabase Site URL and Redirect URLs with the final domain. Use Vercel Hobby for personal, non-commercial use.
   The Vision API routes declare `maxDuration = 60` and cap requests at 4,400,000 bytes against Vercel's standard 4.5 MB limit.
   Original images go directly to Supabase Storage. See [Vercel Hobby](https://vercel.com/docs/plans/hobby) and
   [Function limits](https://vercel.com/docs/functions/limitations).

## 7. Production smoke test (5 minutes)
1. Open `/app` signed out → redirected to `/login`. Try to sign up — there is no sign-up path; invite only.
2. Sign in with an administrator-provisioned user. If custom SMTP is configured, also verify invitation and password-reset delivery to an app user who is outside the project team.
3. Measure → Staircase: 3000 mm floor-to-floor, 150 mm max riser → 20 risers × 150 mm. Save to history.
4. Workspace → New project, add a confirmed spec (e.g. floor-to-ceiling height 3.0 m); attach the staircase result.
5. Vision → New session with a floor-plan image, link the project, accept the AI disclosure, Analyse. Confirm the
   ceiling-height question is not asked (it is prefilled from the project). Clarify → Constraints → Prepare → Prompt → Export ZIP.
6. Settings → Export data downloads JSON. Sign out.
7. With two disposable users, confirm user B sees none of user A's project data and cannot list or download A's private files.
   Check the signed-out path as well. Confirm the `studio` bucket is private. The dashboard's administrator views do not test RLS.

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
