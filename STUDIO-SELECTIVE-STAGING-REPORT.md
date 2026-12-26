# Studio — Selective Staging Report

Date: 2026-12-24  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

---

## Decision: **`NO-GO — NOTHING STAGED`**

**Zero files were staged.** Final Check A identified an unverified-provenance image fixture (`tests/fixtures/real-floor-plans/residential-12x8.png`). Per strict pre-staging policy, execution **stopped before staging** for owner review without modifying, excluding, or deleting any file.

---

## 1. Branch, HEAD & Pre-Staging Git State
- **Branch:** `poc/architectural-engine`
- **HEAD:** `b0c8677b4346c0c4084e5345cb1281e6a76cb615`
- **Staged files:** `0` (`git diff --cached --name-only` is empty)
- **Approved allowlist reviewed:** `206` unique paths in [STUDIO-FINAL-207-FILE-ALLOWLIST-REVIEW.md](file:///c:/prompt-enhancer/STUDIO-FINAL-207-FILE-ALLOWLIST-REVIEW.md)

---

## 2. Final Check A — Image Fixture Provenance (`tests/fixtures/real-floor-plans/`)

| Fixture | Documented Source / Provenance (`FLOOR-PLAN-VALIDATION-REPORT.md`) | Test Necessity | Sensitive Info | License / Attribution Status | Classification |
| --- | --- | --- | --- | --- | --- |
| `complex-house.jpg` | Boereck's sample residential floor plan (`https://commons.wikimedia.org/wiki/File:Sample_Floorplan.jpg`) | Required by `real-floor-plans.test.ts` (Case B) | None | Public-domain drawing; attributed in `FLOOR-PLAN-VALIDATION-REPORT.md` | **PASS** |
| `tower-house.jpg` | Tower House ground-floor plan, William Burges, *The Building News*, 1880 (`https://commons.wikimedia.org/wiki/File:Tower_House_ground_floor_plan.jpg`) | Required by `real-floor-plans.test.ts` (Case C) | None | Public-domain drawing; attributed in `FLOOR-PLAN-VALIDATION-REPORT.md` | **PASS** |
| `ramsey-house.gif` | Ramsey House HABS sheet, H. D. McMillan, 1934 (`https://commons.wikimedia.org/wiki/File:Ramsey-house-knox-floor-plan-habs-tn1.gif`) | Original HABS GIF retained beside PNG | None | Public-domain (HABS); attributed in `FLOOR-PLAN-VALIDATION-REPORT.md` | **PASS** |
| `ramsey-house.png` | PNG conversion of Ramsey House HABS sheet above | Required by `real-floor-plans.test.ts` (Case D) | None | Public-domain (HABS); attributed in `FLOOR-PLAN-VALIDATION-REPORT.md` | **PASS** |
| `residential-12x8.png` | Described in `FLOOR-PLAN-VALIDATION-REPORT.md:13` as: *"User-provided 12 × 8 m residential sheet. ... Its origin and as-built status are unverified."* | Required by `real-floor-plans.test.ts` (Case A) | None visible | **No license, permission, or external source documented** | **`BLOCKED`** |

---

## 3. Final Check B — Geometry Evidence Test (`tests/unit/geometry/capture-evidence.test.ts`)
- **Output directory:** `docs/validation/quality-engineering/` (`8` PNGs + `a-residence-evaluation.json`).
- **Git status of output directory:** Untracked (`git ls-files docs/validation/quality-engineering/` returned empty) and **excluded** from the 206-file allowlist, so generated PNGs cannot enter selective staging.
- **Overwrite risk:** Running `capture-evidence.test.ts` **overwrites** existing PNGs/JSON in `docs/validation/quality-engineering/`. The test was **not** modified or re-run during this task.

---

## 4. Final Check C — Database Migration Separation (`supabase/migrations/`)
Confirmed exact filenames, ascending order, and presence in the 206-file allowlist (not executed or connected to Supabase):
1. `20261208000031_rpc_idempotency.sql`
2. `20261209000032_design_records.sql`
3. `20261209000033_agent_budget_ledger.sql`
4. `20261209000034_agent_budget_authorize_lock.sql`

---

## 5. Staged File Verification & Confirmation
- **Exact staged file count:** **`0`**
- **No commit, push, migration, or deployment occurred.**
- **Blocker requiring owner decision:** Confirm provenance/distribution permission for `tests/fixtures/real-floor-plans/residential-12x8.png` (or instruct whether to exclude it and update Case A of `real-floor-plans.test.ts` / `traces.ts` in a separate authorized change) before authorizing selective staging.
