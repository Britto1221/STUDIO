# STUDIO — AI-First Phase 3 Evidence Manifest

**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## 1. File Hashes (SHA-256)

| File | Change Type | SHA-256 |
|---|---|---|
| [pixel-snap.ts](file:///c:/prompt-enhancer/src/lib/vision/pixel-snap.ts) | Created (untracked) | `D65518F72E117A213B88F9A6AE7355140DBF5BD3EE72F04DE4BED3996F08D052` |
| [requests.ts](file:///c:/prompt-enhancer/src/lib/vision/requests.ts) | Modified (unstaged) | `66956A426C6B0574931FE4BA080D4973120EBFDA3943176CE48CFF3F6795D7BA` |
| [vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts) | Modified (unstaged) | `9095BA9EC48695DE2BF90A1CBB79128D8291C5F10B51C6534EE98D6935FF877F` |
| [ai-first-phase3.test.ts](file:///c:/prompt-enhancer/tests/unit/vision/ai-first-phase3.test.ts) | Created (untracked) | `2DF1035E247319BEC5FF21CCFBBBDF515ED46A7FB797EB68229E0D1074395997` |
| [phase3-fixture-metrics.json](file:///c:/prompt-enhancer/test-results/ai-first-phase3/phase3-fixture-metrics.json) | Generated (untracked) | `1251C8389084411CD55BA61761F2508A1FE182D1015E0704133510ED17535765` |

---

## 2. Four-Fixture Pixel-Snap Alignment Metrics

From [phase3-fixture-metrics.json](file:///c:/prompt-enhancer/test-results/ai-first-phase3/phase3-fixture-metrics.json) (using real `processOpenCV` Stage A/B `wallGraph` against perturbed perimeter wall readings; note: primary perimeter box references used for alignment error measurement):

| Fixture | OpenCV Candidates | Snapped | Ambiguous | Rejected | Mean Norm Error (Before → After) | Rooms (Before → After) | `validateGeometry()` Errors |
|---|---:|---:|---:|---:|---:|---:|---:|
| `synthetic-12x8` | 9 | 4 | 0 | 0 | `0.00600` → **`0.00035`** | `1` → `1` | `0` |
| `complex-house` | 73 | 1 | 1 | 2 | `0.00600` → **`0.00504`** | `1` → `1` | `0` |
| `tower-house` | 174 | 0 | 0 | 4 | `0.00600` → **`0.00600`** | `1` → `1` | `0` |
| `ramsey-house` | 100 | 1 | 0 | 3 | `0.00600` → **`0.00546`** | `1` → `1` | `0` |

---

## 3. Verification Commands & Exit Codes

1. **Vitest Suite (`--maxWorkers=1`):**
   ```powershell
   npx vitest run tests/unit/vision/ai-first-phase3.test.ts tests/unit/vision/ai-first-phase2.test.ts tests/unit/vision/ai-first-phase1.test.ts tests/unit/vision/layout.test.ts tests/unit/vision/sketch-model.test.ts tests/unit/vision/building.test.ts tests/unit/vision/real-floor-plans.test.ts tests/unit/vision/analyze-route.test.ts tests/unit/geometry/verify.test.ts tests/unit/geometry/components.test.ts --maxWorkers=1
   ```
   - Outcome: **10 test files passed, 158/158 tests passed** (`34.01s`), `EXIT_VITEST=0`.
2. **TypeScript Check:** `npx tsc --noEmit` → `EXIT_TSC=0`.
3. **ESLint Check:** `npx eslint src/lib/vision/pixel-snap.ts src/lib/vision/requests.ts src/lib/gemini/vision.ts tests/unit/vision/ai-first-phase3.test.ts` → `EXIT_LINT=0` (`0` errors, `0` warnings).
