# STUDIO — PHASE 2H.2 LIVE VEHICLE EXECUTION REPORT

## 1. Execution Path (`tests/e2e/phase2h2-live-webgl.spec.ts`, `EXIT_PW=0`)
- **Live Model:** `nvidia/nemotron-3.5-super-vl:free`
- **Live ScenePlan & Validation:** `carObjects=1`, `category: "vehicle"`, `carScore=1`.
- **Geometry Assembly (`buildAssemblyFromScenePlan` -> `buildSportsCoupeAssembly`):** `carChildren > 0`.
- **Chromium WebGL Screenshot:** `test-results/phase2h2/live-vehicle-webgl.png` (visually inspected: deep-blue bodywork, glass windshield, four wheels, headlights, door handles, side mirrors, studio ground plane).
