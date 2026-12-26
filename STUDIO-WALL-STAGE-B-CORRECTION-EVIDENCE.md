# STUDIO — Stage B Correction Evidence Manifest

**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`  
**Pre-existing Modified Files (`git diff --name-only`):** Unchanged (`9` pre-existing files; zero unrelated `src/` files touched).

---

## 1. Modified & Updated Artifact Hashes (SHA-256)

| File | Role | SHA-256 |
|---|---|---|
| [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts) | Corrected `buildWallJunctionGraphStageB()` (`B1a` + `B1b`) | `01D3BCF031057DC1C881C7DDE65619982AB2B56645CB064016081DF89B10A490` |
| [wall-extraction.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/wall-extraction.test.ts) | Added 2 focused Stage B regression unit tests (6/6 passing) | `5475757DA3CB5CAC3882EB73EF4266602AAFB106BC8A79702A4887DACD6F7063` |
| [audit-metrics.json](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/audit-metrics.json) | Updated 4-fixture accuracy metrics post-Stage B correction | `EB259F6E5FD6C716149A06CAD00B13A6BED9AE932DF33A2FDC341C9DE1FF4991` |
| [synthetic-12x8-accuracy-audit-overlay.png](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/synthetic-12x8-accuracy-audit-overlay.png) | Post-correction visual overlay (`synthetic-residential-12x8.png`) | `BED450CDEAC21BA81880195E9038402345293583BCC0A3C30D3F8056349A35F3` |
| [complex-house-accuracy-audit-overlay.png](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/complex-house-accuracy-audit-overlay.png) | Post-correction visual overlay (`complex-house.jpg`) | `8F08D2B2F689FDF28AC29FE0914F42F679A5062BD457E13D7D67FE1D14FE2D70` |
| [tower-house-accuracy-audit-overlay.png](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/tower-house-accuracy-audit-overlay.png) | Post-correction visual overlay (`tower-house.jpg`) | `6127CDEB6C988782EE49A0560B40AB40F0F9EA3B7A970B451CA2C18DD97C099B` |
| [ramsey-house-accuracy-audit-overlay.png](file:///c:/prompt-enhancer/test-results/wall-geometry-accuracy-audit/ramsey-house-accuracy-audit-overlay.png) | Post-correction visual overlay (`ramsey-house.png`) | `D0C1C8C7B714570E6A17C3E4009248064D01A12FAEBA9FB0A6CC4438E53CCAE1` |

---

## 2. Verification Commands & Exit Codes

1. **Vitest Regression & Canonical Geometry Suite (`--maxWorkers=1`):**
   ```powershell
   npx vitest run tests/unit/eval/wall-extraction.test.ts tests/unit/eval/wall-geometry-accuracy-audit.test.ts tests/unit/eval/wall-opening-stair-feasibility.test.ts tests/unit/eval/semantic-geometric-investigation.test.ts tests/unit/vision/real-floor-plans.test.ts tests/unit/visual/structural.test.ts tests/unit/geometry/ --maxWorkers=1
   ```
   - Outcome: **25 test files passed, 217/217 tests passed** (`76.53s`), `EXIT_VITEST=0`.
2. **TypeScript Check:** `npx tsc --noEmit` → `EXIT_TSC=0`.
3. **ESLint Check:** `npx eslint src/lib/image-processing/wall-extraction.ts tests/unit/eval/wall-extraction.test.ts` → `EXIT_LINT=0`.
