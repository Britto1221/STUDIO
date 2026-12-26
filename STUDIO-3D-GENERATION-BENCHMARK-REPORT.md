# Studio — 3D Generation Benchmark Report & Live Hydrogen Plan

Date: 2026-12-23  
Branch: `poc/architectural-engine`  
HEAD Commit: `b0c8677b4346c0c4084e5345cb1281e6a76cb615`

## 1. Status Overview

- **Offline deterministic 3D pipeline:** **Implemented and verified** (zero paid AI calls).
- **Live `gemini-4-hydrogen` benchmark:** **Blocked / Awaiting explicit authorization** (no paid API calls executed).
- **Feature lock:** `gemini-4-hydrogen` is the sole production 3D model (`$1.50/1M` input, `$7.50/1M` output incl. thinking per `src/lib/gemini/pricing.ts:13`); `gpt-6-luna` remains test-only.

## 2. Offline Verified Baseline (`A-residence`)

Captured via Studio's canonical `compileConstruction()` and CPU software renderer `renderModelViews()` (note: CPU z-buffer preview for automated inspection — **not** a photorealistic WebGPU path-traced final render):
- Evidence directory: `docs/validation/quality-engineering/` (`a-residence-{front,rear,left,right,top,axonometric,perspective,golden-hour}.png`, `a-residence-evaluation.json`).
- **Scene performance (`measureScenePerformance`):** `197` draw calls, `4,448` triangles, `20` unique materials, `15` unique textures, `128px` max texture size (**0 warnings** on both desktop & mobile budgets).
- **Independent dual evaluation (`quality-evaluation.ts`):** `accuracy: 100/100 (approved: true)`, `visual: 100/100 (approved: true)`, `overallApproved: true`, `viewpointCoverage: 7/7`.
- **Minor visual finding preserved honestly:** In `a-residence-perspective.png` and `a-residence-golden-hour.png`, porch columns peek a few pixels through the timber canopy top in the existing fixture.
- **Note on path-traced renderer:** `src/lib/geometry/still-renderer.ts` is not present at that path (`Test-Path` → `False`); interactive WebGL/Three.js + GTAO lives in `src/features/vision/geometry3d/geometry-studio.tsx` and CPU inspection rendering lives in `src/lib/geometry/software-render.ts`.

## 3. Proposed Bounded Live Hydrogen Benchmark Plan (Zero Calls Made)

To replace mocked baselines with measured production data while honoring the **`$3.00` per-session / `$9.00` 3-session envelope**:

| Fixture | Scope | Planned Stages | Est. Requests | Est. Cost (USD) | Hard Cap (USD) |
| --- | --- | --- | ---: | ---: | ---: |
| 1. `A-residence` | Single-storey residential plan | Understand → Design → Construct → Inspect → Critique | 3–5 | ~$0.15–$0.35 | $0.60 |
| 2. `B-multistorey` | Two-storey with stair core void | Understand → Design → Construct → Inspect → Critique | 4–6 | ~$0.25–$0.50 | $0.60 |
| 3. `C-courtyard` | Courtyard layout & daylight zoning | Understand → Design → Construct → Inspect → Critique | 3–5 | ~$0.15–$0.35 | $0.60 |
| 4. Targeted edit | Single non-destructive opening edit | Inspect → Propose → Apply → Re-inspect | 2–3 | ~$0.10–$0.25 | $0.45 |
| 5. Protected-geometry refusal | Attempt to alter confirmed wall | Inspect → Critique (must refuse override) | 2 | ~$0.08–$0.20 | $0.45 |
| **Total (bounded run)** | **5 scenarios across ≤3 authorized sessions** | **Max 2 critique cycles each** | **14–21** | **~$0.73–$1.65** | **$2.70** (under `$3.00` cap) |

### Required Before Running Live Calls
1. Explicit user authorization for up to `$2.70` USD of `gemini-4-hydrogen` calls (and confirmation of `STUDIO_AGENT_HMAC_SECRET` / `GEMINI_API_KEY` in the isolated benchmark environment).
2. Confirmation that migrations `000032`–`000034` are applied to the target **non-production** Supabase database so `reserve_agent_budget` / `settle_agent_budget` enforce hard stops atomically.
3. Capture real `tokensIn`, `tokensOut`, `reasoningTokens`, `imageCount`, `elapsedMs`, `acceptedOperations`, `rejectedOperations`, and rendered inspection PNGs per stage.
