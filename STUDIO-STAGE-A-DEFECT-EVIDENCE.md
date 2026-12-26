# STUDIO — Stage A Defect Investigation Evidence Manifest

**Date:** 2026-12-24  
**Branch / HEAD:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461`

---

## 1. Baseline & Investigation Artifacts (SHA-256)

| Artifact | Role | SHA-256 |
|---|---|---|
| [wall-extraction.ts](file:///c:/prompt-enhancer/src/lib/image-processing/wall-extraction.ts) | Frozen `B1a`/`B1b` implementation (unmodified) | `01D3BCF031057DC1C881C7DDE65619982AB2B56645CB064016081DF89B10A490` |
| [stage-a-defect-investigation.test.ts](file:///c:/prompt-enhancer/tests/unit/eval/stage-a-defect-investigation.test.ts) | Candidate-level pipeline tracer & 10-experiment Stage A suite | `EC141C6016D89DC720DC1A4BF9345CCE9F2ADFCF28937E0895A06EBED4F4B245` |
| [stage-a-experiments.json](file:///c:/prompt-enhancer/test-results/stage-a-defect-investigation/stage-a-experiments.json) | 40 experiment × fixture JSON records (`SA-0`–`SA-6`) | `C9CCB3D495A936CABB1B9EED2081D83188332211322A19C385B6FD32B9C1474E` |
| [candidate-traces-summary.json](file:///c:/prompt-enhancer/test-results/stage-a-defect-investigation/candidate-traces-summary.json) | Connected-component & per-candidate Stage A/B traces | `2D4E1F82485D28E28C77D91E14C30320A27388D238F27431848CF437AF44AE2B` |
| [overlay-hashes.json](file:///c:/prompt-enhancer/test-results/stage-a-defect-investigation/overlay-hashes.json) | SHA-256 index for visual defect overlays | `03468F7280A4F9EE4391BBFD99D54A2A986180D5F6838451ED9E0A35CB900F25` |
| [synthetic-12x8-stage-a-defects.png](file:///c:/prompt-enhancer/test-results/stage-a-defect-investigation/overlays/synthetic-12x8-stage-a-defects.png) | Visual defect overlay (`synthetic-residential-12x8.png`) | `E36B0CDB6A2B89AE06275DE0333ACAF02B4881CB3BA1E211209D716FCED7C465` |
| [complex-house-stage-a-defects.png](file:///c:/prompt-enhancer/test-results/stage-a-defect-investigation/overlays/complex-house-stage-a-defects.png) | Visual defect overlay (`complex-house.jpg`) | `779DFC3559000EA06113B7985A839CE809D7D991CFA50682B3858E3E9DCB1CE7` |
| [tower-house-stage-a-defects.png](file:///c:/prompt-enhancer/test-results/stage-a-defect-investigation/overlays/tower-house-stage-a-defects.png) | Visual defect overlay (`tower-house.jpg`) | `D82E1FC6070E54F44FEE453767A3DD20FA53F1D853CF839BB255224BC95BD1E3` |
| [ramsey-house-stage-a-defects.png](file:///c:/prompt-enhancer/test-results/stage-a-defect-investigation/overlays/ramsey-house-stage-a-defects.png) | Visual defect overlay (`ramsey-house.png`) | `34A928EA52093F35BE74585733B0DCE3A65652BB0DCA415EA07AECF3B065014E` |

---

## 2. Verification Commands & Exit Codes

1. **Vitest Investigation & Regression Suite (`--maxWorkers=1`):**
   ```powershell
   npx vitest run tests/unit/eval/stage-a-defect-investigation.test.ts tests/unit/eval/wall-extraction.test.ts tests/unit/eval/wall-geometry-accuracy-audit.test.ts tests/unit/eval/wall-opening-stair-feasibility.test.ts tests/unit/visual/structural.test.ts --maxWorkers=1
   ```
   - Outcome: **5 test files passed, 12/12 tests passed** (`20.91s`), `EXIT_VITEST=0`.
2. **TypeScript Check:** `npx tsc --noEmit` → `EXIT_TSC=0`.
3. **ESLint Check:** `npx eslint tests/unit/eval/stage-a-defect-investigation.test.ts` → `EXIT_LINT=0`.
