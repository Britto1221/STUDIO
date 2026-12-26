# STUDIO — Phase 3 Final Evidence Audit Manifest

**Audit Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Git State (prior to creating the 3 final audit report files):** `STAGED=0`, `UNSTAGED=15`, `UNTRACKED=2214` (zero `src/` modifications during this audit).

---

## 1. Inspected File Hashes (SHA-256, Verified Unchanged)

| File | SHA-256 |
|---|---|
| [pixel-snap.ts](file:///c:/prompt-enhancer/src/lib/vision/pixel-snap.ts) | `D65518F72E117A213B88F9A6AE7355140DBF5BD3EE72F04DE4BED3996F08D052` |
| [requests.ts](file:///c:/prompt-enhancer/src/lib/vision/requests.ts) | `66956A426C6B0574931FE4BA080D4973120EBFDA3943176CE48CFF3F6795D7BA` |
| [vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts) | `9095BA9EC48695DE2BF90A1CBB79128D8291C5F10B51C6534EE98D6935FF877F` |
| [ai-first-phase3.test.ts](file:///c:/prompt-enhancer/tests/unit/vision/ai-first-phase3.test.ts) | `2DF1035E247319BEC5FF21CCFBBBDF515ED46A7FB797EB68229E0D1074395997` |
| [phase3-fixture-metrics.json](file:///c:/prompt-enhancer/test-results/ai-first-phase3/phase3-fixture-metrics.json) | `1251C8389084411CD55BA61761F2508A1FE182D1015E0704133510ED17535765` |

---

## 2. Verified Test, TypeScript & ESLint Commands (Matching Exact Inspected Hashes)

1. `npx vitest run tests/unit/vision/ai-first-phase3.test.ts tests/unit/vision/ai-first-phase2.test.ts tests/unit/vision/ai-first-phase1.test.ts tests/unit/vision/layout.test.ts tests/unit/vision/sketch-model.test.ts tests/unit/vision/building.test.ts tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/analyze-route.test.ts tests/unit/geometry/verify.test.ts tests/unit/geometry/components.test.ts --maxWorkers=1`
   - Result: **10 test files passed, 158/158 tests passed** (`34.01s`), `EXIT_VITEST=0`.
2. `npx tsc --noEmit` → `EXIT_TSC=0`.
3. `npx eslint src/lib/vision/pixel-snap.ts src/lib/vision/requests.ts src/lib/gemini/vision.ts tests/unit/vision/ai-first-phase3.test.ts` → `EXIT_LINT=0` (`0` errors, `0` warnings).
