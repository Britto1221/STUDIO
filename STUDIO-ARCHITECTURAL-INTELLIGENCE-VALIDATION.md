# Studio Architectural Intelligence Validation

**Status:** **Verified offline (`web-search-and-architectural.test.ts`, `phase2f-measure-accuracy.test.ts`) + Verified live (`phase2i-live-validation.spec.ts`)**

## Findings
- `CHAT_AGENT_SYSTEM` in [system-prompts.ts](file:///c:/prompt-enhancer/src/lib/chat/system-prompts.ts) enforces:
  - Distinguishing `confirmed`, `observed`, `inferred`, and `proposed` facts.
  - Never claiming code compliance or structural certification.
  - Resolving building typology, site/solar orientation, climate-specific opening and shading logic, daylight, structural bays, roof/drainage, materials, floor plans, elevations/sections, and incremental design refinement (`apply_targeted_correction`, `retrieve_architectural_knowledge`).
- **Verification:** `tests/unit/3d-engine/web-search-and-architectural.test.ts` (`2/2` passed) and `tests/unit/3d-engine/phase2f-measure-accuracy.test.ts` (`3/3` passed across all 21 Measure calculators).
