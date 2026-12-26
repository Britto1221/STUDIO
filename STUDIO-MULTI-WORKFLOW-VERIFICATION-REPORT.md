# Studio — Multi-Workflow Execution & Stress Verification Report

**Date:** 2026-12-24  
**Mode:** Strictly Offline (`$0.00` live AI spend; 0 outbound network requests).

---

## 1. Workflow Result Matrix

| Workflow | Plan | Geometry | Assembly | Refinement | Render | Save/Reopen | Result |
|---|---|---|---|---|---|---|---|
| 1. Luxury modern villa | Valid | Canonical/Plan | `SceneManifest` | Grounding verified | PNG verified (canonical) | JSON round-trip | **PASS** |
| 2. Architectural interior | Valid | Plan | `SceneManifest` | Grounding verified | PNG verified (canonical) | JSON round-trip | **PASS** |
| 3. Sports car | Valid | Plan | `SceneManifest` | Grounding verified | N/A (GLB disabled in prod) | JSON round-trip | **PASS** |
| 4. Futuristic city | Valid | Plan | `SceneManifest` | Grounding verified | N/A (GLB disabled in prod) | JSON round-trip | **PASS** |
| 5. Medieval castle | Valid | Plan | `SceneManifest` | Grounding verified | N/A (GLB disabled in prod) | JSON round-trip | **PASS** |
| 6. Mechanical robot | Valid | Plan | `SceneManifest` | Grounding verified | N/A (GLB disabled in prod) | JSON round-trip | **PASS** |
| 7. Natural landscape | Valid | Plan | `SceneManifest` | Grounding verified | N/A (GLB disabled in prod) | JSON round-trip | **PASS** |
| 8. Product visualization | Valid | Plan | `SceneManifest` | Grounding verified | N/A (GLB disabled in prod) | JSON round-trip | **PASS** |
| 9. Organic sculpture | Valid | Plan | `SceneManifest` | Grounding verified | N/A (GLB disabled in prod) | JSON round-trip | **PASS** |
| 10. Reference reconstruction | Valid | Canonical/Plan | `SceneManifest` | Grounding verified | PNG verified (canonical) | JSON round-trip | **PASS** |

---

## 2. Concurrency, Editing, Failure Isolation & Stability
- **Concurrent workflows:** Verified `2`, `3`, `5`, and `10` concurrent `UnifiedSceneRuntime` executions with zero shared-state contamination and `0` remaining children after `dispose()`.
- **Same-scene editing & chaining:** Verified add/remove/lighting/save-reopen without corrupting unrelated assets.
- **Failure isolation:** Verified unsupported `glb-mesh` / invalid runtime failure does not affect sibling `UnifiedSceneRuntime` instances.
- **Repeated stability:** 5 repeated executions produced identical serialized `SceneManifest` outputs with `0` outbound `fetch` calls.

---

## 3. Verdict
**CONDITIONAL PASS — DOCUMENTED LIMITATIONS** (All offline sequential, concurrent, editing, failure-isolation, and canonical PNG render checks passed; live `ANTHROPIC_API_KEY` generation and non-architectural GLB production rendering remain disabled/blocked.)
