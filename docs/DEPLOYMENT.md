# Deploying Studio K (Vercel + Supabase + Gemini, free tiers)

Nothing here creates a paid resource. Do not attach a billing account to the Gemini key unless you
deliberately want paid usage; Studio K never enables it.

## 1. Create the Supabase project
1. https://supabase.com/dashboard → New project (Free plan). Pick the region nearest the user. Save the database password somewhere safe.
2. Project Settings → API Keys: copy the **Project URL** and the **publishable key** (`sb_publishable_…`).
   Studio K does not need the secret/service-role key — do not put it in Vercel.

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
Authentication → Emails → templates "Invite user" and "Reset password": keep the default `{{ .ConfirmationURL }}` links.
(Free-plan email sending is rate-limited; for more than a few emails per hour configure custom SMTP.)

## 4. Provision the user (owner-only)
Authentication → Users → **Invite user** → enter Zuhaira's email. She receives a link → `/auth/callback` →
sets her password at `/reset-password` → lands in `/app`. A profile row is created automatically.
To remove the login itself later: Authentication → Users → … → Delete user (this also deletes all her rows
through `on delete cascade`; empty her storage first from Settings → "Delete all my data", or Storage → studio → her folder).

## 5. Gemini API key (free tier)
1. https://aistudio.google.com/apikey → Create API key (in a Google Cloud project **without** billing).
2. Check the model list and free-tier rate limits for your key: https://ai.google.dev/gemini-api/docs/models and
   https://ai.google.dev/gemini-api/docs/rate-limits. Pick a multimodal model with structured output on the free tier
   and set it as `GEMINI_MODEL`.
3. Read https://ai.google.dev/gemini-api/terms. On the unpaid tier Google may use submitted content to improve its
   products and human reviewers may read it. Studio K shows this disclosure and requires consent before the first AI call;
   the user can switch AI off in Settings at any time. Check that the Gemini API is available in the user's region.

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
| `AI_DAILY_REQUEST_LIMIT` | e.g. `40` (keep below your key's daily free quota) |
| `AI_SESSION_REQUEST_LIMIT` | e.g. `8` |
| `AI_TIMEOUT_MS` | `45000` |

3. Deploy. Then update Supabase Site URL / Redirect URLs (step 3) with the final domain.
The Vision API routes declare `maxDuration = 60` (within the Hobby plan limit).

## 7. Production smoke test (5 minutes)
1. Open `/app` signed out → redirected to `/login`. Try to sign up — there is no sign-up path; invite only.
2. Accept the invite, set a password, sign in.
3. Measure → Staircase: 3000 mm floor-to-floor, 150 mm max riser → 20 risers × 150 mm. Save to history.
4. Workspace → New project, add a confirmed spec (e.g. floor-to-ceiling height 3.0 m); attach the staircase result.
5. Vision → New session with a floor-plan image, link the project, accept the AI disclosure, Analyse. Confirm the
   ceiling-height question is not asked (it is prefilled from the project). Clarify → Constraints → Prepare → Prompt → Export ZIP.
6. Settings → Export data downloads JSON. Sign out.
7. Supabase → Table editor: confirm rows exist only for this user; Storage → studio shows files under her user id only.

## Local development
```
cp .env.example .env.local   # fill in values
npm install
npm run dev                  # http://localhost:3000
npm test                     # unit + database policy tests (PGlite, no Docker needed)
E2E_EMAIL=… E2E_PASSWORD=… npm run test:e2e   # browser journeys against a real Supabase project
```
