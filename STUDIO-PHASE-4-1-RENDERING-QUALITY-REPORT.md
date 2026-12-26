# STUDIO PHASE 4.1 — RENDERING QUALITY & VEHICLE GEOMETRY REPORT

## 1. Verdict
**`PASS`**

---

## 2. Renderer Audit & Production Integration
- **Three.js Studio Rig (`attachAutomotiveStudioRig()` in `src/lib/3d-engine/procedural-assembly.ts`):** Adds real Three.js `HemisphereLight`, key `DirectionalLight` (shadow-casting), fill `DirectionalLight`, and rim `DirectionalLight` to any `THREE.Scene`.
- **Deterministic Multi-Light Software Rasterizer (`renderThreeGroupToPng()`):** Upgraded from single-light flat shading to 3-point directional + specular highlight shading at `1280×720` resolution, ensuring deterministic offline execution in Node.js without claiming WebGL raytracing.

---

## 3. Geometry, Material & Lighting Upgrades
- **Body (`src/lib/3d-engine/vehicle-builder.ts`):** Upgraded `buildSportsCoupeAssembly()` to a 14-point beveled `ExtrudeGeometry` automotive silhouette with sculpted hood, curved windshield/fastback roofline, front splitter, rear diffuser, and rear glass.
- **Wheels:** Upgraded each of the 4 wheels (`wheel-fl`, `wheel-fr`, `wheel-rl`, `wheel-rr`) with tire, alloy rim, 5-spoke star pattern (`spoke-0..4`), brake disc (`brake-disc`), and central hub.
- **PBR Materials:** Distinct `MeshPhysicalMaterial` presets for `metallic-paint` (`metalness: 0.86`, `clearcoat: 1.0`), `glass` (`transmission: 0.6`, `transparent: true`), `rubber`, `alloy-metal`, `chrome`, `headlight-emissive`, `taillight-emissive`, and `matte-dark`.
- **Paint Comparison:** Verified both Metallic Sapphire Blue (`#1e4d8c`) and Metallic Crimson Red (`#9b1c2c`).

---

## 4. Rendered 1280×720 PNGs (`test-results/general-3d/vehicle/phase-4-1/`)
- `front-three-quarter.png`
- `side-profile.png`
- `rear-three-quarter.png`
- `material-crimson.png` (material comparison)

Total test + 4× `1280×720` render execution time: **680 ms**.

---

## 5. Verification Results
- `npx tsc --noEmit`: `EXIT_TSC=0`
- `npx eslint src/lib/3d-engine/procedural-assembly.ts src/lib/3d-engine/vehicle-builder.ts tests/unit/3d-engine/general-vehicle-generation.test.ts`: `EXIT_ESLINT=0`
- `npx vitest run tests/unit/3d-engine`: `EXIT_VITEST=0` — **9 test files passed, 19 tests passed** (including `luna6-villa-execution.test.ts`, confirming zero architectural regression).

---

## 6. Known Limitations
- `renderThreeGroupToPng()` is a deterministic CPU triangle rasterizer; full WebGL environment-map reflections require a browser/WebGL context.
- Live semantic critique (`critiqueRenderedSceneWithClaude()`) remains pending `ANTHROPIC_API_KEY`.
