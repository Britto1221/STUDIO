# STUDIO PHASE 4 — VEHICLE GENERATION REPORT

## 1. Verdict
**`PASS`** (offline procedural + deterministic verification; live semantic critique remains pending `ANTHROPIC_API_KEY`).

---

## 2. Existing Engine Audit & General-Purpose Assessment
- **Reusable:** `ScenePlan` (`src/lib/3d-engine/scene-plan.ts`, already includes `"vehicle"` category and `"procedural-assembly"` strategy), `assembleManifestFromPlan()` (`src/lib/3d-engine/pipeline.ts`), `evaluateSceneQuality()` (`src/lib/3d-engine/quality-evaluator.ts`), `evaluateRenderedPng()` (`src/lib/3d-engine/visual-evaluator.ts`), and `SceneManifest` (`src/lib/scene/manifest.ts`).
- **Architecture-Specific Gap:** `renderModelViews()` (`src/lib/geometry/software-render.ts`) only accepts architectural `Geometry` (walls/floors/openings/roof). To support general-purpose 3D objects without duplicating the engine, `src/lib/3d-engine/procedural-assembly.ts` adds reusable PBR material helpers (`createPbrMaterial()`), beveled profile extrusion (`createBeveledProfileMesh()`), and a general-purpose `THREE.Object3D` software rasterizer (`renderThreeGroupToPng()`).

---

## 3. Vehicle ScenePlan & Procedural Geometry
- **Builder:** `buildSportsCoupeAssembly()` and `validateVehicleAssembly()` in `src/lib/3d-engine/vehicle-builder.ts`.
- **Hierarchy & Inventory:**
  - `main-body`: `chassis-and-body` (beveled `ExtrudeGeometry` coupe profile), `front-bumper`, `rear-bumper`, `cabin-windows`, `windshield`.
  - `wheels`: `wheel-fl`, `wheel-fr`, `wheel-rl`, `wheel-rr` (each with tire, alloy rim, and central hub, grounded at `y = 0.34m`).
  - `details`: `headlight-l/r`, `taillight-l/r`, `mirror-l/r`, `door-l/r`, `door-handle-l/r`, `front-grille`, `exhaust-l/r`.
- **Materials:** `MeshPhysicalMaterial` presets for `metallic-paint` (`metalness: 0.85`, `clearcoat: 1.0`), `glass` (`transmission: 0.55`, `transparent: true`), `rubber`, `alloy-metal`, `headlight-emissive`, `taillight-emissive`, and `matte-dark`.

---

## 4. Rendered PNGs, Persistence & Editing
- **Rendered Views (`test-results/general-3d/vehicle/`):**
  - `front-three-quarter.png`
  - `side-profile.png`
  - `rear-three-quarter.png`
- **Pixel Evaluation (`evaluateRenderedPng()`):** All 3 views passed (`inspectedPixels: true`, `nonBackgroundRatio > 0.05`, `colorDiversity > 0.05`).
- **Persistence:** `vehicle-manifest.json` saved and reopened via `SceneManifest.parse()` with full equality, preserving `studio` environment, transforms, and bounds.
- **Editing Isolation:** Modifying `mirror-l.position.y` left `wheel-fl.position` unchanged.

---

## 5. Verification Results
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint src/lib/3d-engine/procedural-assembly.ts src/lib/3d-engine/vehicle-builder.ts tests/unit/3d-engine/general-vehicle-generation.test.ts`: `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` — **9 test files passed, 19 tests passed** (including `luna6-villa-execution.test.ts`, confirming zero architectural regression).

---

## 6. Known Limitations
- Live semantic image critique (`critiqueRenderedSceneWithClaude()`) was not executed because `ANTHROPIC_API_KEY` is unavailable.
- Software rasterizer (`renderThreeGroupToPng()`) provides deterministic studio directional shading rather than full WebGL raytraced reflections.
