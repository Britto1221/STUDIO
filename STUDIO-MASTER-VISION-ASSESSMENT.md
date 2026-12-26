# STUDIO — Master Product Vision & AI 3D Generation Architecture Assessment (Reports 1–8)

**Date:** 2026-12-24  
**Mode:** Strictly Read-Only Assessment & Planning (`$0.00` live AI spend; zero `src/` or `tests/` edits; zero Git mutations).  
**Git Baseline:** `poc/architectural-engine` @ `f52fd49ef1b58e444aec02ea23093456aa710461` (`0` staged, `15` unstaged modified, `2,226` untracked).  
**Offline Baseline Checks:** `npx tsc --noEmit` (`EXIT_TSC=0`), targeted Vitest (`tests/unit/pascal`, `tests/unit/agent`, `tests/unit/vision/ai-first-phase1.test.ts`–`phase4a.test.ts`: `15` files, `84` tests passed, `EXIT_VITEST=0`).

---

## Feature Lock Conflict Notice (Section 12)

> [!CAUTION]
> **Explicit Approval Required Before Implementation:**  
> Studio's current active feature lock mandates:
> 1. `gemini-4-hydrogen` (`PRIMARY_GEMINI_MODEL` in [src/lib/env.ts](file:///c:/prompt-enhancer/src/lib/env.ts)) as the sole production 3D generation model (`gpt-6-luna` test-only).
> 2. No additional AI providers, no new connector categories, no MCP, and no alternative generation engines.
> 3. Architecture-centric canonical `Geometry` (`walls`, `openings`, `slabs`, `forms`, `components`).
>
> Evolving Studio into a **general-purpose AI 3D creation platform** ("Describe anything. Create it in 3D" across characters, products, vehicles, natural & creative environments) **directly conflicts** with clauses (1) and (2) of the feature lock. No external 3D generation providers or non-architectural engines will be integrated without explicit owner authorization.

---

## Report 1 — Existing Architecture Audit

| Subsystem | Observed Implementation | Status |
|---|---|---|
| **Pascal Editor** | `@pascal-app/core@1.1.6`, `@pascal-app/nodes@1.1.6`, `@pascal-app/viewer@1.1.6`, `@pascal-app/lingo@0.5.0`. [src/lib/pascal/scene.ts](file:///c:/prompt-enhancer/src/lib/pascal/scene.ts) adapts canonical `Geometry` -> `PascalScene` (`SiteNode`, `BuildingNode`, `LevelNode`, `WallNode`, `DoorNode`, `WindowNode`, `SlabNode`, `ColumnNode`). [pascal-preview.tsx](file:///c:/prompt-enhancer/src/features/vision/pascal/pascal-preview.tsx) and [pascal-lab.tsx](file:///c:/prompt-enhancer/src/features/architecture-lab/pascal-lab.tsx) mount `<Viewer>` under `acquireSceneReadOnlyLease()`. Unsupported items (`form`, `stair`, `pergola`, `wall.facade`) render via `ExtensionLayer` using `buildReferenceScene(..., { textures: false })`. | **Implemented (Read-Only Preview)**; Interactive editing **Not Implemented** |
| **VISION** | [src/features/vision/studio.tsx](file:///c:/prompt-enhancer/src/features/vision/studio.tsx), `/api/vision/{analyze,resolve,refine,verify,edit}`. AI-first Phases 1–4A implemented in [layout-schema.ts](file:///c:/prompt-enhancer/src/lib/vision/layout-schema.ts), [gemini/vision.ts](file:///c:/prompt-enhancer/src/lib/gemini/vision.ts), [gemini/layout.ts](file:///c:/prompt-enhancer/src/lib/gemini/layout.ts), [pixel-snap.ts](file:///c:/prompt-enhancer/src/lib/vision/pixel-snap.ts), [vision/layout.ts](file:///c:/prompt-enhancer/src/lib/vision/layout.ts). | **Implemented & Tested Offline** (Phases 1–4A); Phase 4B/4C **Not Implemented** |
| **AI Understanding & Routing** | [src/lib/env.ts](file:///c:/prompt-enhancer/src/lib/env.ts) (`PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen"`, `/luna/i` blocked), [src/lib/gemini/provider.ts](file:///c:/prompt-enhancer/src/lib/gemini/provider.ts) (`generateJson`, `generateWithTools`), [src/lib/vision/analysis-provider.ts](file:///c:/prompt-enhancer/src/lib/vision/analysis-provider.ts) (`openai` default for drawing analysis or `gemini`), [src/lib/agent/provider-plan.ts](file:///c:/prompt-enhancer/src/lib/agent/provider-plan.ts). | **Implemented** |
| **Coordinator & DesignRecord** | [src/lib/agent/coordinator.ts](file:///c:/prompt-enhancer/src/lib/agent/coordinator.ts), [design-record.ts](file:///c:/prompt-enhancer/src/lib/agent/design-record.ts), [agent-service.ts](file:///c:/prompt-enhancer/src/lib/agent/agent-service.ts), [tool-orchestrator.ts](file:///c:/prompt-enhancer/src/lib/agent/tool-orchestrator.ts), `/api/agent/coordinator`. Stages: `understand -> design -> construct -> inspect -> critique -> improve -> complete/paused`. | **Implemented & Tested Offline** |
| **Geometry & Operations** | Canonical `Geometry` (`src/lib/vision/schemas.ts`), [canonical.ts](file:///c:/prompt-enhancer/src/lib/model/canonical.ts) (`preserveConfirmed`, `carryConfirmed`), [operations.ts](file:///c:/prompt-enhancer/src/lib/model/operations.ts) (`ModelOperation` union), [validate.ts](file:///c:/prompt-enhancer/src/lib/geometry/validate.ts), [building.ts](file:///c:/prompt-enhancer/src/lib/geometry/building.ts), [parametric-form.ts](file:///c:/prompt-enhancer/src/lib/geometry/parametric-form.ts), [components.ts](file:///c:/prompt-enhancer/src/lib/geometry/components.ts). | **Implemented & Tested Offline** |
| **Three.js / WebGPU Rendering** | [geometry-studio.tsx](file:///c:/prompt-enhancer/src/features/vision/geometry3d/geometry-studio.tsx), [artifact-viewer.tsx](file:///c:/prompt-enhancer/src/components/chat/artifact-viewer.tsx), [reference-scene.ts](file:///c:/prompt-enhancer/src/lib/geometry/reference-scene.ts), [stage-scene.ts](file:///c:/prompt-enhancer/src/lib/geometry/stage-scene.ts), [still-render.ts](file:///c:/prompt-enhancer/src/lib/geometry/still-render.ts) + `three-gpu-pathtracer@0.0.28`, [three-mesh-bvh-webgpu-shim.js](file:///c:/prompt-enhancer/src/lib/geometry/three-mesh-bvh-webgpu-shim.js), [software-render.ts](file:///c:/prompt-enhancer/src/lib/geometry/software-render.ts). | **Implemented** (Architectural `Geometry` only; no GLB/splat/point-cloud scene loader) |
| **Chat, MEASURE, WORKSPACE, Auth, Billing** | Chat: `/api/chat`, [orchestrator.ts](file:///c:/prompt-enhancer/src/lib/chat/orchestrator.ts), [chat-workspace.tsx](file:///c:/prompt-enhancer/src/components/chat/chat-workspace.tsx). MEASURE: 21 calculators in [registry.ts](file:///c:/prompt-enhancer/src/features/calculators/registry.ts). WORKSPACE/Projects: [projects/actions.ts](file:///c:/prompt-enhancer/src/features/projects/actions.ts), Supabase Auth + RLS + Storage. Billing/Ledger: [chat-budget.ts](file:///c:/prompt-enhancer/src/lib/gemini/chat-budget.ts), [budget-ledger.ts](file:///c:/prompt-enhancer/src/lib/agent/budget-ledger.ts). | **Implemented** |

---

## Report 2 — Gap Analysis (Architectural Studio → General-Purpose 3D Platform)

1. **Domain & Representation Lock (`Geometry` vs Multi-Representation):** Studio's entire pipeline (`ModelOperation`, `buildReferenceScene`, `validateGeometry`, `pascalSceneFromGeometry`) assumes an architectural `Geometry` schema (`walls`, `openings`, `slabs`, `forms`, `roof`). It cannot natively represent arbitrary external `.glb`/`.gltf` meshes, 3D Gaussian Splats (`.ply`/`.splat`/`.spz`), point clouds, or organic characters/vehicles without forcing them into `forms` (`mesh`), losing materials/skeletons/splat radiance.
2. **No Asynchronous 3D Asset Job Queue:** `/api/chat` (`maxDuration = 180`) and `/api/agent/coordinator` (`maxDuration = 300`) are synchronous request/response handlers. Hosted Text-to-3D / Image-to-3D / Multi-view providers take 15s–180s+ per asset and require async job orchestration, webhook/polling state, partial failure recovery, and asset caching.
3. **No General Scene Graph / Assembly Layer:** `Scene` assembly currently compiles architectural `ConstructionPlan`s. General scenes need a **Scene Manifest** (`SceneNode[]` with transforms, bounds, grounding/contact constraints, lighting, environment HDRI, and per-asset `representationType`).
4. **No Interactive Pascal Editing Sync:** Pascal is currently read-only (`acquireSceneReadOnlyLease()`). Even within architecture, users cannot edit in Pascal and sync deltas back to `Geometry`.
5. **Single-Provider Understanding vs Multi-Method Generation:** Gemini (`gemini-4-hydrogen`) is strong at multimodal reasoning, planning, and tool/critique orchestration, but it is **not** a general-purpose textured 3D mesh or Gaussian splat generator.

---

## Report 3 — 3D Technology Research

| Technology / Representation | Strengths | Weaknesses | Studio Role |
|---|---|---|---|
| **Polygon Meshes (`GLB`/`glTF 2.0` + PBR)** | Industry standard; supported natively by Three.js (`GLTFLoader`), WebGL/WebGPU, `three-gpu-pathtracer`, and export pipelines; supports skeletal rigs & PBR maps. | Struggles with hair, foliage, fuzzy/transparent volumes without high polycounts. | **Primary general-purpose asset representation** for objects, products, characters, vehicles, props. |
| **Procedural / Parametric Geometry** | Exact dimensions, lightweight, editable parameters, crisp architectural edges, deterministic `validateGeometry()`. | Poor for organic shapes (animals, sculpted characters, complex foliage). | **Primary for architecture & structured parts** (reuse Studio's `Geometry` + Pascal + `parametric-form.ts`). |
| **3D Gaussian Splatting (3DGS)** | Photorealistic view-dependent lighting, complex natural environments, fast rasterization in WebGL/WebGPU adapters. | Large memory footprint; poor collision/CAD editing; limited downstream CAD/3D-print export. | **Optional future adapter** for photorealistic environments / scans (render-only via Three.js splat plugin). |
| **Neural Implicit / SDF** | Smooth organic surfaces, CSG-friendly. | Requires marching cubes / mesh extraction for standard web rendering & export. | **Upstream generator internal only** (consume exported GLB, not raw SDF in browser). |
| **Hybrid Scenes** | Combines procedural architecture/terrain + AI-generated GLB hero props/characters + HDRI lighting in one Three.js scene. | Requires unified bounding-box grounding, scale normalization, and per-node export rules. | **Recommended target architecture for Studio.** |

---

## Report 4 — Proposed System Architecture

```
User Input (Text / Sketch / Reference Images / Existing Asset)
   │
   ▼
[1. Input Understanding]  (Existing Gemini / Vision layer — semantic intent, style, constraints)
   │
   ▼
[2. Scene Planner]        (Structured ScenePlan: hero assets, supporting props, architecture, terrain, lighting)
   │
   ▼
[3. Intelligent Generation Router]
   ├─► Architectural / Structured ──► Existing Studio ConstructionCompiler + Canonical Geometry (+ Pascal)
   ├─► Procedural Terrain / Props ──► Deterministic Procedural Builders
   └─► General Objects / Organic  ──► Async 3D Asset Job Queue ──► External/Open-Source 3D Provider (GLB)
   │
   ▼
[4. Representation-Aware Asset Registry] (AssetRecord: id, category, representation, bounds, glbUrl/geometry, provenance)
   │
   ▼
[5. Scene Assembler]      (Transform placement, ground-plane contact, collision/overlap check, HDRI + lighting)
   │
   ▼
[6. AI Evaluation]        (Multi-view software/WebGL snapshots + geometric bounds check -> separate Visual vs Geometric scores)
   │
   ▼
[7. Iterative Refinement] (Regenerate/adjust only failing asset IDs; preserve passing assets)
   │
   ▼
[8. Interactive Three.js Runtime] (Representation adapters: Canonical Geometry + GLTFLoader + optional Splat adapter)
```

---

## Report 5 — Provider Evaluation (Verified External Capabilities)

| Provider / Model | Type | Capabilities | Output Formats | Verified Cost / Access (2025–2026) | Integration Feasibility |
|---|---|---|---|---|---|
| **Tripo3D API** | Hosted API | Text-to-3D, Image-to-3D, Multi-view (`v3.1` / `H3.5`) | `GLB`, `OBJ`, etc. | Pay-as-you-go (`$0.01`/credit); `~$0.15–$0.30` geometry, `~$0.20–$0.50+` textured. | **High** — direct REST API + Stripe top-ups, no high monthly gate. |
| **Meshy API** | Hosted API | Text-to-3D, Image-to-3D, PBR textures (`Meshy 7.x`) | `GLB`, `STL`, `3MF` | Requires Pro plan (`~$20/mo`+) or wrapper (Runware `~$0.20–$0.80`/model). | **Medium-High** — mature API, subscription-gated direct access. |
| **Hyper3D Rodin** | Hosted API | High-fidelity quad topology & PBR (`Gen-2`/`Gen-2.5`) | `GLB`, `OBJ`, `FBX`, `USDZ`, `STL` | Business plan (`~$120/mo`) or serverless via Fal/Runware (`~$0.40+`/gen). | **Medium** — best topology quality, higher cost/gate. |
| **Hunyuan3D 2.0** (Tencent) | Open-Source | Text/Image/Multi-view to textured mesh, controllable polycount | `GLB` / Mesh | Self-hosted GPU compute or serverless GPU endpoint. | **Medium** — strong quality & no per-seat SaaS lock-in, requires GPU hosting. |
| **TRELLIS** (Microsoft) | Open-Source | Structured latents (O-Voxels), fine detail, PBR & 3DGS | `GLB`, `3DGS` | Self-hosted GPU compute or serverless GPU endpoint. | **Medium** — flexible representations, requires GPU hosting. |

---

## Report 6 — Implementation Roadmap (Independently Testable Phases)

| Phase | Objective | Systems Affected | Key Dependencies | Acceptance Criteria | Complexity |
|---|---|---|---|---|---|
| **P1: Representation-Aware Scene Contract** | Introduce `SceneManifest` + `SceneAssetNode` supporting `canonical-geometry` AND `glb-mesh` (plus extensible `splat`/`point-cloud` slots) alongside existing `Geometry`. | `src/lib/scene/`, `src/lib/geometry/reference-scene.ts` | Owner approval of roadmap | Existing architectural `Geometry` renders identically; sample GLB loads in `SceneManifest` with bounds & transform. | Medium |
| **P2: Async Generation Job & Cost Ledger** | Add persistent async job table/runner (`queued -> generating -> ready/failed`) with cancellation, retry limits, and `BudgetLedger` cost reservation. | `src/lib/agent/`, Supabase jobs store | P1, DB migration approval | Jobs survive refresh, enforce budget caps, never fake progress. | Medium-High |
| **P3: Gemini Understanding & Scene Planner** | Extend Studio's existing Gemini planner to output a multi-asset `ScenePlan` routing each asset to `procedural-architecture`, `procedural-env`, or `external-3d`. | `src/lib/gemini/`, `src/lib/agent/coordinator.ts` | P1, Feature-lock amendment | Text/image prompts classify into valid `ScenePlan`s offline in unit tests. | Medium |
| **P4: First 3D Asset Provider Adapter (Tripo3D / Serverless)** | Implement one provider adapter behind an abstract `AssetGenerator` interface returning cached `GLB` + bounds + provenance. | `src/lib/3d-providers/` (new isolated module) | P2, P3, API key & budget approval | Single prompt generates a valid GLB asset, caches it, and records exact cost. | Medium |
| **P5: Scene Assembly, Grounding & Evaluation** | Assemble multiple assets onto a shared ground plane/environment, capture multi-view snapshots, and run Stage 6 Visual vs Geometric critique + Stage 7 targeted asset regeneration. | `src/lib/agent/`, `software-render.ts` | P1–P4 | Floating/overlapping assets detected and corrected without regenerating passing assets. | High |
| **P6: Interactive Viewer & Chat/Pascal Continuity** | Upgrade `FullScreenArtifactViewer` & `GeometryStudio` to explore hybrid scenes (`GLB` + architectural `Geometry`), plus optional Pascal handoff for architectural nodes. | `src/components/chat/`, `src/features/vision/` | P1, P5 | **Milestone 1 achieved:** Prompt -> Complete 3D Scene -> Interactive Exploration. | Medium |

---

## Report 7 — Risk & Cost Analysis

- **Financial / API Cost:** A multi-asset scene with 5–10 generated GLBs (`$0.20–$0.50` each) + Gemini planning/critique (`~$0.02–$0.10`) costs `$1.00–$5.00+` per complex scene if uncached. **Mitigation:** Mandatory `BudgetLedger` pre-reservation, asset deduplication/caching by content hash, and reusing procedural geometry for simple walls/floors/terrain.
- **Latency & Serverless Timeouts:** Generating multiple 3D assets sequentially exceeds Vercel's 180s–300s route limit. **Mitigation:** Background async job orchestration with incremental asset streaming to the client.
- **Quality & Geometry Mismatch:** AI 3D meshes often have unnormalized scale, floating pivots, or non-manifold geometry. **Mitigation:** Deterministic post-download normalization (unit-scale bounding box, bottom-center pivot grounding, `validate` bounds check) before scene assembly.
- **Feature-Lock & Regression Risk:** Replacing `Geometry` would break Studio's tested architectural workflows (`135` unit test files). **Mitigation:** Wrap `Geometry` as one first-class representation inside `SceneManifest` rather than replacing it.

---

## Report 8 — Final Recommendation

1. **Reuse as-is:** Gemini (`gemini-4-hydrogen`) as the **Input Understanding, Scene Planning, and AI Evaluation** brain; `DesignRecord` + `BudgetLedger` + `tool-orchestrator` security guardrails; Supabase Auth/RLS/Storage; `Three.js` + `WebGPU`/`three-gpu-pathtracer` viewer core.
2. **Keep & Isolate for Architecture:** `Geometry`, `buildingFromSketch`, `ModelOperation`, and **Pascal Editor** (`@pascal-app/*`) — keep them intact for architectural/precision workflows without forcing non-architectural assets (characters, vehicles, organic scenes) through Pascal.
3. **Extend Incrementally:** Wrap `reference-scene.ts` and `FullScreenArtifactViewer` with a **Representation-Aware `SceneManifest`** so Three.js can compose `canonical-geometry` + `glb-mesh` assets in one interactive scene.
4. **Build Separately:** An isolated **Async 3D Asset Generation Router & Job Queue** (`src/lib/3d-providers/`) starting with **one hosted GLB API** (e.g., **Tripo3D** for pay-as-you-go simplicity, or **Hunyuan3D 2.0 / TRELLIS** on a dedicated GPU endpoint for open-source control).
5. **First Milestone Target:** **Prompt → Gemini ScenePlan → 1–3 Cached GLB / Procedural Assets → Grounded Three.js Scene → AI Multi-View Evaluation → Interactive Exploration**, gated behind explicit owner approval to amend the feature lock.
