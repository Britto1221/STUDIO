# Studio — Production Reconciliation Report

Date: 2026-12-23  
Branch: `poc/architectural-engine`  
Source HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615` (`Improve Studio architectural execution and remove product usage allowances`)  
Production URL: `https://studio-zeta-seven-39.vercel.app`

---

## 1. Deployment Identity & Inspection Status

- **Vercel CLI (`vercel`), GitHub CLI (`gh`), and Supabase CLI (`supabase`):** All three are **not installed** in this local environment (`Get-Command` confirmed absent).
- **Vercel deployment ID / deployed commit SHA / alias target:** **BLOCKED** (requires `vercel inspect studio-zeta-seven-39.vercel.app` or Vercel dashboard access).
- **Remote Supabase migration history:** **BLOCKED** (requires `supabase migration list` or authorized read-only SQL access).

---

## 2. Production vs. Verified Local Route & Header Comparison

Measured via read-only `curl -I` against `https://studio-zeta-seven-39.vercel.app` and bounded `http.get` against local `next start` (`.next-synthetic` build):

| Route | Local Status | Prod Status | Local `Cache-Control` | Prod `Cache-Control` |
| --- | --- | --- | --- | --- |
| `/` | `307` → `/app` | `307` → `/login` | `s-maxage=31536000` | `public, max-age=0, must-revalidate` |
| `/login` | `200 OK` | `200 OK` | `private, no-cache, no-store, max-age=0, must-revalidate` | `private, no-cache, no-store, max-age=0, must-revalidate` |
| `/about` | `200 OK` | `307` → `/login?next=%2Fabout` | `s-maxage=31536000` | `public, max-age=0, must-revalidate` |
| `/privacy` | `200 OK` | `307` → `/login?next=%2Fprivacy` | `s-maxage=31536000` | `public, max-age=0, must-revalidate` |
| `/terms` | `200 OK` | `307` → `/login?next=%2Fterms` | `s-maxage=31536000` | `public, max-age=0, must-revalidate` |
| `/manifest.webmanifest` | `200 OK` | `307` → `/login?next=%2Fmanifest.webmanifest` | `public, max-age=0, must-revalidate` | `public, max-age=0, must-revalidate` |
| `/api/health` | `200 OK` | `200 OK` | `no-store` | `public, max-age=0, must-revalidate` |

### Security Header Comparison

| Header | Source (`next.config.ts`) | Local Response (all 7 routes) | Production Response (`studio-zeta-seven-39.vercel.app`) |
| --- | --- | --- | --- |
| `Content-Security-Policy` | Configured (`default-src 'self'`, `'wasm-unsafe-eval'`, Supabase, HF, jsDelivr, `frame-ancestors 'none'`) | **Present** | **Absent** |
| `X-Content-Type-Options` | `nosniff` | `nosniff` | **Absent** |
| `X-Frame-Options` | `DENY` | `DENY` | **Absent** |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | `strict-origin-when-cross-origin` | **Absent** |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | `camera=(), microphone=(), geolocation=()` | **Absent** |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains` | `max-age=63072000; includeSubDomains` | `max-age=63072000; includeSubDomains; preload` (Vercel edge) |
| `X-Powered-By` | Disabled (`poweredByHeader: false`) | **Absent** | `Next.js` (**Present** on `/login`) |

---

## 3. Root-Cause Classification

**Confirmed Root Cause:** **Older Vercel deployment** (pre-dates local `next.config.ts`, `src/proxy.ts`, `src/app/about/page.tsx`, `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, and `src/app/api/health/route.ts`).

### Supporting Evidence
1. Production `/login` still emits `X-Powered-By: Next.js`, whereas local `next.config.ts:29` sets `poweredByHeader: false` (and local `next start` omits `X-Powered-By`).
2. `src/app/about/page.tsx`, `src/app/privacy/page.tsx`, `src/app/terms/page.tsx`, and `src/app/api/health/route.ts` are **untracked** local files not yet committed/pushed/deployed.
3. Local `src/proxy.ts:13` gates only `/app` and `/app/*`, allowing `/about`, `/privacy`, `/terms`, and `/manifest.webmanifest` to serve `200 OK`, whereas production redirects all of them to `/login?next=...`.
4. `src/app/auth/callback/route.ts:6` enforces `ALLOWED_NEXT = /^\/(app(\/[\w\-/]*)?|reset-password)$/`, preventing open-redirect abuse.

No source-level routing or security-header defects were found locally; the mismatch is strictly because local changes have not been deployed to Vercel.

---

## 4. Final Decision

**NO-GO for immediate public production release** until external gates are completed:
- Target Supabase verification & ordered migration application (`000032`–`000034`).
- Bounded live `gemini-4-hydrogen` benchmark (`$2.70` cap).
- Selective Git commit/push & Vercel deployment + post-deploy header/route verification.
