# Licences and attribution

Status of every third-party component that the architectural engine touches. Read from each
repository's `LICENSE` file on 2026-12-04 unless marked otherwise. Re-check before any release.

## Adopted

| Component | Use in Studio | Licence | Copyright / notice | Notes |
|---|---|---|---|---|
| `@pascal-app/core`, `@pascal-app/viewer`, `@pascal-app/nodes` 1.1.6 (npm) | Architectural scene schema, node geometry, viewer | MIT | Copyright (c) 2026 Pascal Group Inc. | Source read from `pascalorg/editor`, the same MIT licence. Pinned exact versions. |
| `three` 0.187.0 | Existing WebGL viewer and the shared geometry renderer | MIT | Three.js authors | Already a dependency. |
| `sharp` 0.35.6 | Server-side crops of drawings and EXIF rotation for the recognition passes | Apache-2.0 (its prebuilt binaries bundle libvips, LGPL-3.0) | Lovell Fernandez and sharp contributors | Was already installed as a transitive dependency; now declared exactly. Repeat the libvips notice in the About page before release. |
| `@techstark/opencv-js` 4.12 | Sketch line and contour processing | Apache-2.0 | OpenCV authors | Already a dependency. |
| `@huggingface/transformers`, `onnxruntime-web` | Existing browser inference | MIT | Hugging Face, Microsoft | Already a dependency. |
| Gemini API (`@google/genai`) | Architectural understanding and verification | Service terms | Google | Server-side only. |

## Studied, not copied

| Repository | Licence | Decision |
|---|---|---|
| `thatguywhodoestecheverysatnight/FloorPlanNet` | MIT (code, copyright 2026 FloorPlanNet contributors) | Benchmarked only. The shipped ONNX model is **not** used and **not** redistributed: no licence for the model weights was found in the repository, and it was trained on synthetic plans only. Benchmark results are in `docs/PROGRESS.md`. |
| `R-zin/FloorPlanParser` | CC BY-NC 4.0 (`LICENSE` states CubiCasa5K licence) | No code, weights or assets copied. Non-commercial licence, and its model is CubiCasa5K-trained. Only the general method (compare extracted geometry against original references with a multimodal model) was reimplemented independently. |
| `rivu-nyu/BreakingCAD` | MIT (copyright 2025 PaperCAD Edge Team) | Integration discontinued. Its vision module is a mock, and the real path needs Qualcomm NPU and PaddleOCR code. Nothing taken. |
| `vercel-labs/gemini-chatbot` | Apache-2.0 (copyright 2023 Vercel, Inc.) | Used as a pattern only: messages with inline tool-style controls. No code copied. If any code is later copied, keep the Apache-2.0 notice and mark the change. |
| `pascalorg/editor` (full app) | MIT | Only the packages above are used. The full editor is not the default Vision interface. |
| `NovaShang/BimDown` (commit `4f4a644`) | MIT (copyright 2025 BimDown Contributors) | Studied for its plan-to-model conventions. No code copied. Ideas reimplemented independently: one validator per edit operation, and a flat wire schema that avoids unions the Gemini response schema cannot express (`src/lib/model/operations.ts`). |
| `junglebabydev/floorplay` (Floorimate, commit `aff3959`) | MIT (copyright 2026 Floorimate contributors) | Studied for its viewer navigation. No code copied. Nothing adopted yet: the Pascal viewer already covers the same need. |
| `TangSY/aedifex` (commit `198dfe5`) | MIT (copyright 2026 Pascal Group Inc., via `pascalorg/editor`) | Studied for registry, drag and snap rules, which overlap the Pascal packages already adopted. No code copied. Its licence notice is the same Pascal notice listed under Adopted. |

### Reuse decisions for the studied repositories

- Clamp and enum filtering of model output, and refusal of any unknown operation kind, are written from this project's own schema (`src/lib/model/operations.ts`, `src/lib/vision/schemas.ts`).
- If any of these repositories' code is later copied, record the file, the commit, and the MIT notice here, and keep the notice with the copied file.

## Models and datasets

- FloorPlanNet's `floorplannet_lite.onnx`: **not redistributed.** Weights licence unknown.
- CubiCasa5K (the dataset behind FloorPlanParser and FloorPlanNet's training configs): CC BY-NC 4.0. Not used.
- No pretrained weight is bundled in this repository.

## Attribution required in the product

- Pascal Group Inc. MIT notice for the `@pascal-app/*` packages (included in `node_modules` licence files; repeat in the About page before release).
- Three.js, OpenCV.js and onnxruntime notices, as already required by their licences.



## Architectural knowledge library

`src/lib/architecture/concepts/*` is original editorial text written for Studio: definitions, style profiles, synonyms and modelling notes in this project's own words. No text was copied from architectural textbooks, encyclopaedias or websites. Terminology follows common professional usage, which is not itself protected.

The Getty Art & Architecture Thesaurus (AAT) was considered as a reference vocabulary. The Getty publishes its vocabularies as Linked Open Data under the Open Data Commons Attribution Licence (ODC-By 1.0), which allows reuse with attribution. Nothing from the AAT was imported, so no attribution is owed now. If AAT identifiers or labels are imported later:
- re-read the Getty's current terms;
- keep the AAT identifiers with the imported terms;
- add the attribution to the product's About page.
