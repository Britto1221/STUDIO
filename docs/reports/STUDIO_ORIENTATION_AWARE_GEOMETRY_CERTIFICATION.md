# Studio — Orientation-Aware Architectural Geometry Certification

**Date:** 2027-01-01  
**Files Changed:** `src/lib/universal-architecture/interior-building-v2.ts`, `src/lib/universal-architecture/ai-architect-orchestrator.ts`, `tests/unit/universal-architecture/orientation-geometry.test.ts`

## Coordinate Convention (`northDirectionDeg = 0`)
- `-Z` = North · `+Z` = South (front) · `+X` = East · `-X` = West

## Climate-to-Geometry Mapping
- `vertical_fins` → 5 vertical fin meshes per floor on targeted facade(s) (`v2-shading-<facade>-f<floor>-vertical_fins-<i>`)
- `louvers` → 4 horizontal louver meshes per floor (`v2-shading-<facade>-f<floor>-louvers-<i>`)
- `overhang` → horizontal overhang slab per floor (`v2-shading-<facade>-f<floor>-overhang`)
- Absent `climateStrategy` → zero shading meshes generated (100% backward-compatible).

## Honest Distinction
- **AI-generated strategy:** `siteAnalysis.northDirectionDeg`, `climateStrategy.solarOrientation`, `climateStrategy.shadingStrategy`.
- **Deterministic geometry:** Actual Three.js meshes aligned to every floor, verified in `GLTFLoader` GLB round-trip.
- **Metadata only:** `prevailingWind`, `crossVentilationStrategy`, `daylightNotes`.
- **Simulated performance:** **None** (`simulationPerformed: false` — no thermal/solar/CFD simulation).

## Verification
- **Vitest (`orientation-geometry.test.ts`):** **`3/3` tests PASSED**.
- **TypeScript (`npx tsc --noEmit`):** See turn output (`task-4556`).
