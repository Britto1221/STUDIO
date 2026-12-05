# Licences and attribution

Status of every third-party component that the architectural engine touches. Read from each
repository's `LICENSE` file on 2026-12-04 unless marked otherwise. Re-check before any release.

## Adopted

| Component | Use in Studio | Licence | Copyright / notice | Notes |
|---|---|---|---|---|
| `@pascal-app/core`, `@pascal-app/viewer`, `@pascal-app/nodes` 1.1.6 (npm) | Architectural scene schema, node geometry, viewer | MIT | Copyright (c) 2026 Pascal Group Inc. | Source read from `pascalorg/editor`, the same MIT licence. Pinned exact versions. |
| `three` 0.187.0 | Existing WebGL viewer and the shared geometry renderer | MIT | Three.js authors | Already a dependency. |
| `polygon-clipping` 0.15.7 | Floor plate and envelope footprint operations | MIT | Mike Fogel and contributors | Already shipped through Pascal. Studio declares the same pinned version directly. |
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

### Getty Art & Architecture Thesaurus (imported subset)

`src/lib/architecture/data/aat.json` holds 87 AAT entries (identifier, preferred label, up to six English alternate labels, broader term), one per Studio concept that has an exact AAT match. They were fetched once at development time from the Getty's public SPARQL endpoint by `scripts/curate-aat.mjs` (retrieval date in the file). AAT data is published under the Open Data Commons Attribution License (ODC-By) 1.0. The required attribution, "Contains information from the Art & Architecture Thesaurus (AAT)®, which is made available under the ODC Attribution License", is stored in the data file and shown wherever Vision displays an AAT term. Scope notes were not imported. The app never contacts the Getty at run time.

### Precedent records

`src/lib/architecture/precedents.ts` describes 58 documented buildings in original Studio wording (design strategy and goal pairs about widely documented features). Each record carries its Wikidata item id (Wikidata is CC0). The ids were checked against `data/buildings.csv.gz` of Styles in Stone (Hotham, 2026; code MIT, data derived from Wikidata) at commit b55b32597b29; that file was read at development time and is not shipped. Records also present in the WikiArch case list (ArchLogicRAG, CC0 1.0) are marked. No Wikipedia text, image, or ArchLogicRAG code (GPL-3.0), prompt or prebuilt index (CC BY-SA 4.0) is included.

The full investigation of every resource considered, with versions and decisions, is in [KNOWLEDGE-SOURCES.md](KNOWLEDGE-SOURCES.md).

The [bundled material and environment inventory](../public/materials/LICENSE.md) lists the Poly Haven CC0 sources. Studio's white marble diffuse map is a lightened limestone-derived approximation.
