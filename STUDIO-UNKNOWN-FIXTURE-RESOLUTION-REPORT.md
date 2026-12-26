# Studio — Unknown-Origin Test Fixture Resolution Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

---

## Final Decision: **`READY FOR FRESH STAGING REVIEW`**

*(No files were staged, committed, pushed, migrated, or deployed in this task.)*

---

## 1. Dependency Analysis (`tests/fixtures/real-floor-plans/residential-12x8.png`)

Searched all `src/` and `tests/` files for `residential-12x8`:
- **Only code reference:** `tests/fixtures/real-floor-plans/traces.ts:17` (`id: "a", file: "residential-12x8.png", width: 1536, height: 1024`).
- **Test consumer:** `tests/unit/vision/real-floor-plans.test.ts` read `${dir}/${plan.file}`, verified its SHA-256 hash (`e3f9868ae8d5c2cc2fcedc996b258c31c94fb8d626784b0ab68fe4e73b359d65`), resized it with `sharp`, and passed it to mocked `analyzeVision` alongside `tracedAnalysis(plan)`.
- **Benchmarks / production code:** Zero `src/` files or architectural benchmarks (`tests/fixtures/architecture/benchmarks.ts`) depended on `residential-12x8.png`.
- **Other 4 fixtures:** `complex-house.jpg`, `tower-house.jpg`, `ramsey-house.gif`, and `ramsey-house.png` have documented Wikimedia Commons / HABS public-domain provenance and remain intact.

---

## 2. Files Changed / Created

1. **Created (original synthetic fixture):** `tests/fixtures/real-floor-plans/synthetic-residential-12x8.png`
   - Generated programmatically via `sharp` from an original geometric SVG (`1536×1024`, labeled `SYNTHETIC 12x8m FLOOR PLAN FIXTURE (ORIGINAL)`) matching the 6-room 12 × 8 m trace layout with zero third-party artwork.
   - SHA-256: `1fbf792b93353dca414bc35f8908980a752801ccdc6dfd4031ce9420d5ae8803`.
2. **Updated trace reference:** `tests/fixtures/real-floor-plans/traces.ts:17` (`file: "synthetic-residential-12x8.png"`).
3. **Updated expected fixture hash:** `tests/unit/vision/real-floor-plans.test.ts:41` (`hashes.a` updated to the synthetic PNG's SHA-256; zero assertions weakened).
4. **Updated release manifest & allowlist review:**
   - [STUDIO-RELEASE-FILE-MANIFEST.md](file:///c:/prompt-enhancer/STUDIO-RELEASE-FILE-MANIFEST.md)
   - [STUDIO-FINAL-207-FILE-ALLOWLIST-REVIEW.md](file:///c:/prompt-enhancer/STUDIO-FINAL-207-FILE-ALLOWLIST-REVIEW.md)

---

## 3. Original Fixture Preservation Confirmation

- `tests/fixtures/real-floor-plans/residential-12x8.png` was **NOT deleted, moved, overwritten, modified, staged, or copied**.
- Verified SHA-256 after all edits: `E3F9868AE8D5C2CC2FCEDC996B258C31C94FB8D626784B0AB68FE4E73B359D65` (byte-for-byte identical).
- Verified `git diff --cached --name-only` count: **`0` staged files**.

---

## 4. Updated Release Allowlist Count

- **Approved `INCLUDE`:** **`206`** individual files (removed `residential-12x8.png`, added `synthetic-residential-12x8.png`; all 4 documented Wikimedia/HABS fixtures retained).
- **Excluded (`EXCLUDE`):** `51` individual non-release files (now explicitly including `tests/fixtures/real-floor-plans/residential-12x8.png` and `tests/eval/studio-luna-single.test.ts`) + `2,105` untracked entries in excluded archive/worktree/doc directories + `studio-pascal/`.
- **`BLOCKED`:** **`0`**.

---

## 5. Verification Performed During This Task

| Check | Result | Scope |
| --- | --- | --- |
| `npx vitest run tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/answer-geometry.test.ts` | **PASS (`2 / 2` files, `12 / 12` tests, `7.89s`)** | Verifies synthetic Case `a`, public-domain Cases `b`/`c`/`d`, trace loading, geometry validation, and answer geometry (`EXIT_VITEST=0`). |
| `npx tsc --noEmit` | **PASS (`EXIT_TSC=0`)** | Full repo TypeScript check after edits. |
| `npx eslint tests/unit/vision/real-floor-plans.test.ts tests/fixtures/real-floor-plans/traces.ts` | **PASS (`EXIT_LINT=0`)** | Zero errors, zero warnings on edited files. |

*(Full-repo Vitest/Playwright/build were not re-run in this targeted fixture-resolution task; prior verified baselines remain documented in [STUDIO-FINAL-RELEASE-CANDIDATE-REPORT.md](file:///c:/prompt-enhancer/STUDIO-FINAL-RELEASE-CANDIDATE-REPORT.md).)*

---

## 6. Remaining Blockers (External Authorizations)

1. Owner authorization to run fresh selective staging of the updated `206` `INCLUDE` paths (excluding `residential-12x8.png`).
2. Separate authorizations for: Supabase backup + migrations `000031`–`000034`, bounded `$2.70` live `gemini-4-hydrogen` benchmark, and Vercel deployment (with `STUDIO_DESIGN_RECORD_HMAC_KEY` & OpenAI Vision env vars verified).
