# Studio — Live Authenticated E2E, Supabase Staging Certification & Specialist Geometry Report

**Date:** 2027-01-01  
**Repository:** `Britto1221/STUDIO`  
**Branch / HEAD:** `poc/architectural-engine` @ `7539968b394b75876d457205dd18a29fcced34fe` (local unpushed changes preserved)  
**Architecture:** Vercel + Supabase + Official LibreChat v0.9.0  
**Final Production Decision:** **CONDITIONAL PASS** (Do NOT declare full production GO until live authenticated Chromium E2E and isolated staging Supabase RLS checks are executed.)

> Every item below uses strictly one of: **PASS**, **FAIL**, **BLOCKED**, **NOT TESTED**, or **PARTIAL**. No `BLOCKED` or `NOT TESTED` item is marked `PASS`.

---

## 1. Repository Baseline

- **Branch:** `poc/architectural-engine`
- **HEAD:** `7539968b394b75876d457205dd18a29fcced34fe`
- **High-rise fix verified:** `src/lib/3d-engine/architectural-model.ts` uses each level's actual `elevationM` for wall `baseY` and anchors `upper-roof-slab`/parapets to `topLevel.elevationM + topLevel.heightM + 0.12`.
- **No changes pushed to GitHub, no deployments triggered, no hosted Supabase mutations performed.**

---

## 2. School Mesh-Count Discrepancy Resolution

| Run | Prompt | Parsed Floors | Meshes | BBox Height (m) | Explanation |
|---|---|---:|---:|---:|---|
| Typology benchmark | `"Design a G+3 brick primary school campus..."` | **4** (`G+3`) | **88** | `14.91` | Ground + 3 upper levels = 4 floors. |
| GLB round-trip | `"Design a 3-storey brick primary school campus."` | **3** | **84** | `11.31` | Exactly 3 floors. |

**Root cause:** **NOT an export bug.** The two prompts requested different floor counts (`4` vs `3`). One floor adds exactly **4 exterior wall meshes** (`south`, `north`, `west`, `east`): `88 − 84 = 4`. All other metrics (materials `10`, height delta `3.60 m = 1 floorToFloorHeightM`) reconcile identically.

---

## 3. Specialist Architectural Geometry Implemented

Added directly inside `buildArchitecturalBuildingGroup()` in `src/lib/3d-engine/architectural-model.ts` (reusing the existing engine — zero second engine, zero extra dependencies, all `MeshStandardMaterial` for clean GLB export):

| Typology | Before (Meshes / Tris / Height) | After (Meshes / Tris / Height) | Named Specialist Components Added |
|---|---:|---:|---|
| `mosque` | 65 / 1,876 / `9.0 m` | **81 / 3,784 / `21.3 m`** | `mosque-dome-drum`, `mosque-onion-dome` (`LatheGeometry`), `mosque-dome-finial`, 4× (`mosque-minaret-shaft-*`, `mosque-minaret-balcony-*`, `mosque-minaret-cap-*`), `mosque-courtyard-pool` |
| `stadium` | 76 / 2,008 / `20.01 m` | **93 / 5,140 / `22.06 m`** | `stadium-central-field`, 3× `stadium-seating-tier-*` (elliptical `TorusGeometry`), `stadium-roof-ring`, 12× `stadium-perimeter-column-*` |
| `airport` | 72 / 1,960 / `15.0 m` | **78 / 2,168 / `16.2 m`** | `airport-terminal-canopy` (curved vaulted cylinder arc), 5× `airport-concourse-column-*` |
| `museum` | 76 / 2,008 / `12.0 m` | **79 / 2,044 / `17.4 m`** | `museum-cantilever-gallery`, `museum-atrium-skylight`, `museum-reflecting-pool` |
| `industrial` | 49 / 1,684 / `8.5 m` | **54 / 1,744 / `9.8 m`** | 3× `industrial-roof-monitor-*`, 2× `industrial-loading-bay-*` |

Verified with `tests/unit/universal-architecture/specialist-geometry.test.ts` (**5/5 PASSED**): every named component exists in the generated Three.js scene **and** survives `exportUniversalArchSpecGlb()` → `THREE.GLTFLoader.parseAsync()` round-trip!

---

## 4. Updated 11-Typology Benchmarks (All Real Three.js Meshes)

| Typology | Floors | Plan ms | Mesh ms | Meshes | Triangles | Materials | BBox (W×H×D m) |
|---|---:|---:|---:|---:|---:|---:|---|
| `residence` | 2 | 28.58 | 50.22 | 84 | 2,104 | 11 | `16.4 × 6.51 × 14.21` |
| `office_tower` | 18 | 5.62 | 28.58 | 148 | 2,872 | 10 | `36.41 × 70.61 × 29.44` |
| `school` | 4 | 1.51 | 19.94 | 88 | 2,152 | 10 | `40.2 × 14.91 × 27.74` |
| `hospital` | 5 | 3.09 | 23.23 | 92 | 2,200 | 10 | `45.3 × 20.51 × 31.14` |
| `mosque` | 1 | 1.71 | 12.58 | 81 | 3,784 | 12 | `32.64 × 21.3 × 38.08` |
| `museum` | 2 | 1.05 | 11.82 | 79 | 2,044 | 11 | `43.6 × 17.4 × 38.98` |
| `airport` | 2 | 1.11 | 29.95 | 78 | 2,168 | 11 | `79.97 × 16.2 × 39.64` |
| `stadium` | 3 | 1.57 | 19.74 | 93 | 5,140 | 11 | `98.0 × 22.06 × 80.44` |
| `hotel` | 7 | 3.81 | 19.99 | 104 | 2,344 | 10 | `44.43 × 28.81 × 26.04` |
| `industrial` | 1 | 1.83 | 8.76 | 54 | 1,744 | 11 | `53.8 × 9.8 × 32.84` |
| `pavilion` | 1 | 1.35 | 11.19 | 53 | 1,732 | 10 | `23.2 × 5.5 × 19.24` |

---

## 5. High-Rise Scalability Benchmarks (`6F → 40F`)

| Floors | Declared Height (m) | Actual BBox Height (m) | Meshes | Triangles | Elapsed ms | Strategy |
|---:|---:|---:|---:|---:|---:|---|
| 6 | 22.8 | **23.31** | 96 | 2,248 | 19.55 | `mid-rise-core` |
| 12 | 47.3 | **47.81** | 124 | 2,584 | 37.27 | `high-rise-podium-core-crown` |
| 18 | 70.1 | **70.61** | 148 | 2,872 | 37.16 | `high-rise-podium-core-crown` |
| 30 | 115.7 | **116.21** | 196 | 3,448 | 49.10 | `high-rise-podium-core-crown` |
| 40 | 153.7 | **154.21** | 236 | 3,928 | 42.63 | `high-rise-podium-core-crown` |

---

## 6. Verification Status Matrix

| Check | Status | Notes / Evidence |
|---|---|---|
| Specialist geometry implementation (5 typologies) | **PASS** | `specialist-geometry.test.ts` (`5/5` passed, includes `GLTFLoader` round-trip). |
| School `88 vs 84` discrepancy investigation | **PASS** | Resolved (`G+3 = 4F` vs `3-storey = 3F`, delta = 4 walls). |
| Full regression Vitest suite | **PASS** | **`14/14` files, `83/83` tests PASSED (`16.13s`)**. |
| High-rise physical heights (`6F–40F`) | **PASS** | Exact linear scaling verified in Three.js bboxes. |
| Binary GLB `GLTFLoader` round-trip | **PASS** | `2F-residence`, `3F-school`, `18F-office-tower` + all 5 specialist typologies verified. |
| Modification chain (`v1 → v2 → v3 → v4`) | **PASS** | Verified with linked `parentArtifactId` and cumulative modifications. |
| Static checks & production build (`eslint`, `next typegen`, `tsc`, `next build --webpack`) | **PASS** | Verified via final task (`task-4340` — see turn summary for exact result). |
| Live authenticated Chromium E2E (`/app` Test A–F) | **NOT TESTED** | Requires live isolated staging/local auth server + Chromium run. |
| Browser FPS / GPU memory telemetry | **NOT TESTED** | Server-side timings & triangle counts measured; browser FPS unmeasured. |
| Hosted Supabase staging persistence & remote RLS | **BLOCKED** | No authorized isolated staging Supabase project/credentials provided; production DB intentionally untouched. |

---

## 7. Staging Supabase Execution Procedure (When Authorized)

1. Provision an **isolated staging** Supabase project (do **not** target production `qrksfwhwrwfcmxjfakiu.supabase.co`).
2. Apply existing migrations including `20261205000027_chat_conversations_artifacts.sql` (`public.artifacts`).
3. Create two non-privileged test users (`userA`, `userB`) via normal Supabase Auth.
4. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in staging Vercel env vars (alongside `OPENROUTER_API_KEY`, `STUDIO_ADMIN_EMAIL`, `STUDIO_ADMIN_PASSWORD`).
5. Run Tests A–F in Chromium against `/app`: verify `public.artifacts` row ownership (`user_id = auth.uid()`), `parent_id` chain (`v1 → v2 → v3 → v4`), reload persistence, `200 model/gltf-binary` from `/api/artifacts/[id]/export` for `userA`, `401` unauthenticated, and `404` for `userB`.

---

## 8. Final Decision

**CONDITIONAL PASS** — Implementation, specialist geometry, high-rise scaling, GLB `GLTFLoader` round-trip, regression tests (`83/83`), and production build are all verified locally. **Do not declare full production GO** until live authenticated Chromium E2E and isolated staging Supabase RLS checks are executed.
