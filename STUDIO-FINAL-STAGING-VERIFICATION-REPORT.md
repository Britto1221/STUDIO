# Studio — Final Staging Verification Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

---

## Final Decision: **`STAGING SUCCESSFUL — 206 APPROVED FILES ONLY`**

*(No commit, push, merge, database migration, paid AI call, or deployment was performed.)*

---

## 1. Repository & Allowlist State
- **Branch / HEAD:** `poc/architectural-engine` @ `b0c8677b4346c0c4084e5345cb1281e6a76cb615`
- **Pre-staging index:** `0` staged files
- **Allowlist source:** `206` unique explicit paths in Section D of [STUDIO-FINAL-207-FILE-ALLOWLIST-REVIEW.md](file:///c:/prompt-enhancer/STUDIO-FINAL-207-FILE-ALLOWLIST-REVIEW.md) (`51` individual `EXCLUDE`, `2,105` excluded archive/worktree/doc entries, `0` `BLOCKED`)

## 2. Fixture Provenance & Preservation Verification
- **Synthetic replacement (`tests/fixtures/real-floor-plans/synthetic-residential-12x8.png`):**
  - Exists, **staged** (`hasSynthetic: true`), SHA-256 verified: `1fbf792b93353dca414bc35f8908980a752801ccdc6dfd4031ce9420d5ae8803`.
- **Unknown-origin original (`tests/fixtures/real-floor-plans/residential-12x8.png`):**
  - Untouched on disk, **excluded & NOT staged** (`hasOriginal: false`), SHA-256 verified: `E3F9868AE8D5C2CC2FCEDC996B258C31C94FB8D626784B0AB68FE4E73B359D65`.
- **Documented public-domain fixtures retained:** `complex-house.jpg`, `tower-house.jpg`, `ramsey-house.gif`, `ramsey-house.png`.
- `traces.ts` and `real-floor-plans.test.ts` verified using `synthetic-residential-12x8.png`; zero references to `residential-12x8.png` remain in `src/` or `tests/`.

## 3. Fresh Verification Executed Before Staging
- `npx vitest run tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/answer-geometry.test.ts`: **PASS (`2/2` files, `12/12` tests, `7.41s`, `EXIT_VITEST=0`)**
- `npx tsc --noEmit`: **PASS (`EXIT_TSC=0`)**
- `npx eslint tests/unit/vision/real-floor-plans.test.ts tests/fixtures/real-floor-plans/traces.ts`: **PASS (`EXIT_LINT=0`, `0` errors, `0` warnings)**

## 4. Post-Staging Verification (`git diff --cached` & `git status --short`)
- **Exact staged file count:** **`206`**
- **Unapproved / extra staged files:** **`0`** (`extra: []`)
- **Missing allowlist files:** **`0`** (`missing: []`)
- **Staged deletions or renames:** **`0`** (`deletionsOrRenames: []`)
- **Excluded items confirmed unstaged:** `residential-12x8.png`, `studio-pascal/`, `.worktrees/*`, `.tools/`, `studio-*-benchmark/`, `studio-repair-experiments/`, root `studio-*.json`, `playwright.phase4-1.config.ts`, `tsconfig.floor-plan-check.json`, `tests/phase4-1/*`, `tests/eval/studio-luna-single.test.ts`, and root `STUDIO-*.md` reports.

## 5. Remaining Owner Actions (Not Executed Here)
1. Inspect `git diff --cached` and authorize `git commit` / `git push`.
2. Authorize Supabase backup, read-only `supabase migration list`, and ordered migrations `20261208000031`–`20261209000034`.
3. Authorize bounded `$2.70` live `gemini-4-hydrogen` benchmark on staging.
4. Authorize Vercel deployment (with `STUDIO_DESIGN_RECORD_HMAC_KEY` and OpenAI Vision env vars verified) and post-deploy smoke checks.
