# Studio Live Vision Validation

## Work Performed & Evidence
- Tested `particle-ai/particle-1:free` on **two representative architectural images** in `tests/unit/3d-engine/live-vision-floorplan.test.ts` (`EXIT_VIS2=0`, `18024ms`):
  1. **Floor-plan PNG (`640×420`):** Returned valid JSON with `rooms: ["Living Room", "Kitchen", "Bedroom"]`, `doorsVisible: true`, `windowsVisible: true`, `dimensionsLegible: ["12.0 m"]`, and explicit uncertainty without inventing dimensions.
  2. **2-Storey Elevation PNG (`640×420`):** Returned valid JSON with `drawingType: "architectural elevation"`, `storeys: 2`, `openingsVisible: true`, `dimensionsLegible: ["6.5 m"]`, and explicit uncertainty.
- **Provider Reliability Notes:** Free OpenRouter vision models experience transient `429` rate limits (`google/gemma-4-31b-it:free`) and `503` provider errors (`nvidia/nemotron-3.5-super-vl:free`). `particle-ai/particle-1:free` is validated for Studio's Vision workload, with paid/credit-backed routing recommended for production SLA.
- **Remote verification occurred:** **Yes (live OpenRouter API)**.
