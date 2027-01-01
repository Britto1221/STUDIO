# Studio — Architectural Design Intelligence V2

**Date:** 2027-01-01  
**Files Changed:** `src/lib/universal-architecture/ai-architect-orchestrator.ts`, `tests/unit/universal-architecture/design-intelligence-v2.test.ts`

## Implemented & Wired
- `SiteAnalysisSchema` — dimensions, north direction, access side, setbacks, views, noise sources, assumptions.
- `ClimateStrategySchema` — solar orientation, prevailing wind, cross-ventilation, shading, daylight notes, explicit `simulationPerformed: false` default.
- `CirculationStrategySchema` — public, private, service, accessible paths, entrance hierarchy.
- `SpatialCritiqueSchema` — weaknesses, prioritized improvements, proportion/privacy/daylight notes.
- `CodeComplianceEntrySchema` — jurisdiction, code source, edition, requirement, measured value, explicit `status: "compliant" | "non_compliant" | "unverified"` (default `"unverified"`).
- `DesignAlternativeSchema` — concept, spatial `arrangement`, zoning/circulation/environmental strategies, advantages/disadvantages.
- **System prompt & decision preservation (`runAiArchitecturalDesignLoop()`):** Explicitly instructs the AI to populate all 6 structures and preserves them on `result.intelligence` (never silently discarded).

## Intelligence → Geometry Trace Matrix (Honest)

| Intelligence Field | AI Requested | Preserved in `result.intelligence` | Used by Compiler | Reflected in Geometry | Validated |
|---|:---:|:---:|:---:|:---:|:---:|
| `arrangement` & `stairType` | Yes | Yes | **Yes** | **Yes** | **Yes** |
| `siteAnalysis` (`widthM`, `depthM`, `setbacksM`) | Yes | Yes | **Yes** (clamps buildable footprint inside setbacks) | **Yes** | **Yes** |
| `siteAnalysis` (`northDirectionDeg`, `accessSide`, `views`, `noiseSources`) | Yes | Yes | Metadata only | No | Schema only |
| `climateStrategy` (`solarOrientation`, `prevailingWind`, `shadingStrategy`) | Yes | Yes | Metadata only | No | Schema only (`simulationPerformed: false`) |
| `circulationStrategy` (`publicPath`, `privatePath`, `servicePath`, `accessiblePath`) | Yes | Yes | Metadata only | No (BFS checks `adjacentRoomIds`) | Schema only |
| `spatialCritique` (`weaknesses`, `prioritizedImprovements`) | Yes | Yes | Metadata only | No | Schema only |
| `codeCompliance` | Yes | Yes | Metadata only | No | Schema only (default `"unverified"`) |
| `alternatives` | Yes | Yes | Each alternative's `arrangement` can compile independently | When compiled | Schema only |

## Verification
- **Vitest (`design-intelligence-v2.test.ts` + `ai-architect-orchestrator.test.ts`):** `2/2` files, `5/5` tests PASSED.
- **TypeScript (`npx tsc --noEmit`):** `0` errors.
- **No live AI calls executed.**

## Known Limitations
- Schemas are prepared and unit-tested with mocked fixtures; multi-alternative live generation and jurisdiction-specific code lookup engines are not yet connected.
- `simulationPerformed` remains `false` (no dynamic thermal/CFD simulation).
