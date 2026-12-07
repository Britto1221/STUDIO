# Knowledge sources

Every outside resource considered for Studio's architectural knowledge, with the version looked at, its licence and what Studio does with it.

**Classes**

- **direct**: shipped in the app.
- **curated data**: a reviewed subset shipped as data, with attribution.
- **independent implementation**: the method is reimplemented in Studio's own code, and nothing is copied.
- **dev-only**: used only while developing, never shipped.
- **benchmark-only**: used for tests or evaluation.
- **rejected**: not used.

Licence details for what ships are in [LICENSES.md](LICENSES.md).

## Investigated

| Resource | Version | Licence | Class | What Studio uses |
|---|---|---|---|---|
| Sketchfab architectural references | Search results inspected 2026-12-06; source pages inaccessible in this environment | Per-asset terms and AI permissions **unverified** | not integrated | No models are imported. Search snippets for the [terms](https://sketchfab.com/terms) and [Download API guidelines](https://sketchfab.com/developers/download-api/guidelines) indicate asset-specific licences, attribution and NoAI restrictions; inspect the full current terms and each asset before use. |
| Getty Art & Architecture Thesaurus | SPARQL endpoint, retrieved 2026-12-05 | ODC-By 1.0 | curated data | `src/lib/architecture/data/aat.json`: 87 concepts with AAT id, preferred label, up to six English alternate labels and broader term, each keyed to a Studio concept. Made by `scripts/curate-aat.mjs` (dev-only); a concept without an exact match is left out (see below). |
| ArchLogicRAG | e35bc92127d6 | GPL-3.0 (code); prebuilt index CC BY-SA | independent implementation | The idea of storing precedents as design-logic tuples (strategy → goal) and retrieving them by attributes. No code or index is copied; `precedents.ts` is Studio's own. |
| WikiArch (`data/wikiarch.json` in ArchLogicRAG) | e35bc92127d6 | CC0 | curated data | Names and Wikidata links of modern buildings, used to pick precedents; entries chosen from it carry `wikiarch: true`. It has no text or images; every strategy is Studio's own wording. |
| Wikidata | live, 2026-12-05 | CC0 | curated data | The QID of every precedent, checked offline. |
| Styles in Stone | b55b32597b29 | MIT (code); data from Wikidata (CC0) | dev-only | Used to cross-check precedent QIDs and style attributions. |
| OD-MonuMAI | dfe8ef1b80eb | CC BY 4.0 (stated in the README; the repository has no licence file) | benchmark-only | Its 15-class taxonomy of façade elements (horseshoe, lobed, flat, pointed, ogee, trefoil and rounded arches; Gothic pinnacle; triangular, segmental and broken pediments; serliana; porthole; lintelled doorway; solomonic column) is the checklist for the vocabulary. The images are not used. |
| ArchiTech | b5afa4aa682c | none stated | dev-only | Read as a reference only. With no licence nothing can be reused. |
| ProceduralBuildingsThreeJS | 6c19f1b1f144 | MIT | dev-only | A reference for floor-by-floor façade generation, merging repeated parts and a GTAO pass. Studio's façade builder merges its pieces per material and element, and the viewer and render harness use three.js's own `GTAOPass`. No code was copied. |
| Facade-crafter | a66ba67e0eb1 | MIT | dev-only | Shop-front generators and a material batcher. Studio's `Parts` already merges by material; no code taken. |
| BuildingGeneratorThreeJS | 74cb71b0db1e | MIT | dev-only | A reference for lot-based massing; no code taken. |
| ShapeML | 5875a85474c7 | GPL-3.0 | rejected | Read as a reference for shape-grammar split and repeat rules, stepped ledges and voussoir rings. No GPL code is incorporated; distribution of an adaptation would require assessment of its licence obligations. Studio's own façade grammar (`src/lib/geometry/facade.ts`) implements related ideas independently. |
| arch_generator | 89215e3e1d86 | GPL-3.0 | rejected | GPL; read as a reference only. The idea of arch outlines as profile functions, with a semicircular extrados over cusped arches, is reimplemented in `facade.ts`. |
| monuments-of-india (`amananandrai`) | pinned `367d134e375a` | MIT (code); external textures/assets carry own licences | direct and curated data | Upstream construction code and selected metadata ship with its MIT notice; separately licensed external textures, maps and fonts are not bundled. Full editable canonical integration remains incomplete. |
| buildingSMART `bSDD` & `IFC4.x-specification-models` | audited 2026-12-06 | Each bSDD dictionary has its own licence; IFC terms vary by publication and version | dev-only | Used as domain reference for spatial containment and classification. No modified specification files redistributed; Studio keeps its canonical `Geometry` model. |
| GNI-BIM-Dataset (`ZijianWang-ZW/GNI-BIM-Dataset`) | audited 2026-12-05 | CC BY 4.0 (TUM Georg Nemetschek Institute) | dev-only | Studied architectural component semantics, spatial containment, and core-to-room adjacency patterns; no raw IFC files shipped in production. |
| IFC-Bench (`SiloLink/ifc-bench` / `sylvainHellin/ifc-bench`) | audited 2026-12-06 | Benchmark dataset declares CC BY 4.0; each underlying IFC model retains its own licence | dev-only | Studied spatial query/containment reasoning benchmarks (`src/lib/architecture/reference-index.ts`); no dataset or IFC model is shipped. Check the exact model's rights before reuse. |
| BuildingNet (`buildingnet/buildingnet_dataset`) | audited 2026-12-05 | Non-commercial research agreement only | rejected | Not shipped due to non-commercial restriction; architectural part-segmentation taxonomy (roof, facade, balcony, pier, entrance canopy) informed Studio's component role audit only. |
| Open Heritage 3D (`openheritage3d.org`) | audited 2026-12-05 | Per-dataset Creative Commons (CC BY / CC BY-NC, varies by owner) | dev-only | Not bulk-bundled. Direct import allowed only on explicit user request where the specific item's licence permits. |
| `Funes-World/open-3d-architecture-dataset` | audited 2026-12-05 | CC BY-NC 4.0 | rejected | Non-commercial research terms preclude shipping in Studio's production app. |
| `bilol-makhmudov/monuments` | audited 2026-12-05 | CC BY-SA 4.0 | rejected | ShareAlike obligations require assessment for the intended distribution; metadata studied at development time only. |
| Sketchfab Download API | audited 2026-12-05 | Per-asset Creative Commons (CC BY / CC0 / CC BY-NC, API-gated) | dev-only | No bundled assets; optional future user-initiated import only where per-asset licence and user permissions allow. |
| MIT OpenCourseWare (`ocw.mit.edu`) Architecture | audited 2026-12-05 | CC BY-NC-SA 4.0 | dev-only | Pedagogical architecture structure and tectonic theory consulted as reference only; no copyrighted texts redistributed. |
| islamic-patterns | 6b3815b6757c | MIT | independent implementation | The star-and-cross screen (`pattern: "star-cross"`) is Studio's own octagram and cross geometry; the girih code was not ported. |
| Autodesk Open Architecture Standards | e54861c10999 | Apache-2.0 | dev-only | Its agent skills for core, geometry, layout, program, render and extensions were read. Nothing is adapted yet; if it is, the Apache-2.0 notice goes in LICENSES.md. |

## Required source audit and remaining work

Reviewed 2026-12-06. “AI terms not separately established” means the inspected source did not establish a separate permission for model training or sending content to a third-party provider. It is not a finding that such use is forbidden or permitted. Existing local terms, identifiers and Studio-authored guidance are distinct from copying source text, images or datasets. For every candidate asset, verify its exact licence and provenance before ingestion; this table does not grant permission.

| Resource and inspected source | Architectural value and Studio status | Rights, AI use and remaining work |
|---|---|---|
| [Getty AAT](https://www.getty.edu/research-conservation/tools-databases/vocabularies/data-services/) | Controlled names and alternate terminology; a curated subset feeds phrase matching. | ODC-BY 1.0 with attribution. AI-specific terms not separately established; verify exact intended transfer and retain attribution. Review additional exact matches rather than bulk importing. |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | Identifiers and basic building facts for curated precedents. | Structured data is CC0; other namespaces and linked media have separate rights. AI-specific terms not separately established. Validate individual facts and do not treat linked images as CC0. |
| [ArchLogicRAG](https://github.com/danruili/ArchLogicRAG) and WikiArch | Strategy-to-goal retrieval informed Studio's independent precedent system; WikiArch identifiers informed selection. | Inspect the repository's distinct code, original WikiArch and prebuilt-index licences separately; the prebuilt index is expressly not CC0. No index copied. Verify AI and attribution conditions before using any additional source content. |
| [Archnet](https://next.archnet.org/pages/terms) | Architectural case studies and cultural context; no text or images shipped. | Default eligible content is CC BY-NC 4.0, with additional rights and commercial restrictions. AI use not separately established. Obtain item-specific permission before use beyond stated terms. |
| [Whole Building Design Guide](https://legacy.wbdg.org/space-types/auditorium) | Planning and systems guidance used as a reading reference. | Access to the referenced page was established previously; a blanket licence and AI permission were not established. Individual hosted documents can contain third-party copyrighted material. Do not ingest or redistribute without source-specific terms. |
| [MIT OpenCourseWare](https://ocw.mit.edu/pages/privacy-and-terms-of-use/) | Educational construction and design context; no course text shipped. | Default CC BY-NC-SA 4.0, with separately identified third-party material. Commercial AI use not established; do not ingest course content into production without appropriate rights. |
| [BuildingNet terms](https://github.com/Tencent/BuildingBlock/blob/main/LICENSE-Dataset.txt) | Labelled building parts and segmentation; not shipped. | The reproduced BuildingNet agreement limits dataset use to non-commercial research and education. AI use in commercial Studio is not established; do not ingest the dataset. |
| [IFC-Bench](https://huggingface.co/datasets/sylvainHellin/ifc-bench) | IFC question-answering and spatial reasoning evaluation; no benchmark assets shipped. | Dataset page declares CC BY 4.0; the [project](https://github.com/sylvainHellin/ifc-bench) identifies separate per-model licences. AI evaluation and redistribution need the relevant benchmark version and each model's conditions checked. |
| [GNI BIM Dataset](https://github.com/ZijianWang-ZW/GNI-BIM-Dataset) | Real IFC spatial and component relationships; not shipped. | Repository describes CC BY 4.0 models. Attribution and individual provenance remain necessary; AI-specific terms not separately established. Select and review individual assets before any use. |
| [buildingSMART Data Dictionary](https://technical.buildingsmart.org/services/bsdd/license/) | Classifications, definitions and relations; no dictionary copied. | Each dictionary specifies its own licence, and an unspecified licence reserves rights. AI permission depends on the specific dictionary and intended use; inspect each before ingestion. |
| [IFC specifications](https://technical.buildingsmart.org/services/bsdd/guidelines/) | Spatial containment, element relationships and interchange semantics inform Studio heuristics. | Terms vary by IFC version and publication; no blanket claim covers all versions. No specification text copied. Verify version-specific terms before redistribution or AI use. |
| [Open Heritage 3D](https://openheritage3d.org/) | Heritage scans and multiview geometry; no scans shipped. | Rights are item-specific; availability of a catalogue page does not establish download, redistribution or AI rights. Review each asset and owner statement before use. |
| [OD-MonuMAI](https://github.com/ari-dasci/OD-MonuMAI) | Facade-element recognition taxonomy; no images shipped. | Repository states CC BY 4.0 for annotations and images; assess individual image provenance and AI terms before ingestion, retain attribution. The vocabulary checklist is not evidence of image-model performance. |
| [The Grammar of Ornament](https://www.loc.gov/pictures/item/04011692/) | Historical ornament vocabulary and pattern study; no scan or plate shipped. | The inspected catalogue does not itself grant rights to a particular scan or later edition. AI-specific permission not established; check the individual scan and jurisdiction before reuse. |
| [HABS/HAER/HALS](https://www.nps.gov/subjects/heritagedocumentation/collection.htm) | Measured drawings, photographs and site documentation; no records shipped. | NPS says materials created for these programs are public domain; item-level records may include other material or access restrictions. Check each item's rights and AI-use conditions before selecting evaluation references. |
| [Monuments of India](https://github.com/amananandrai/monuments-of-india/blob/367d134e375ae20100b2e9b9c0726a014dfe02b4/LICENSE) | Procedural source builders and components; pinned JavaScript and metadata integrated. | Code is MIT with notice; upstream third-party textures, fonts and maps have separate licences and are not bundled. AI-specific data rights and historical accuracy are not established by the code licence. Complete protected editing and output validation. |
| [ProceduralBuildingsThreeJS](https://github.com/achrefelouafi/ProceduralBuildingsThreeJS) | Repetition, facade generation and material batching informed independent Studio methods. | Repository code is MIT; check any separate assets before use and retain notice if code is copied. No code copied; AI-specific terms not separately established. |

### Component source investigation, 2026-12-06

These are source reviews, not claims of integrated component coverage. Individual assets and their dependencies require review before reuse.

| Source | Reviewed scope and integration status |
| --- | --- |
| Pascal | The installed Pascal packages are recorded in [LICENSES.md](LICENSES.md). Their presence does not establish general-purpose component composition or complete editable-building coverage. |
| [Open BIM Suite](https://github.com/OpenAEC-Foundation/open-bim-suite) | Repository source is LGPL-3.0-or-later and includes desktop-oriented workflows and separately licensed dependencies. No component code imported in this review; applicability and redistribution obligations remain to be assessed. |
| [Infinigen](https://github.com/princeton-vl/infinigen) | BSD-3-Clause source; Blender/Python procedural generation is not a browser component runtime. No assets imported in this review; individual assets and dependencies need rights and conversion checks. |
| [rakuraku-IFC](https://github.com/Kurikara-dev/rakuraku-IFC) | MIT source at `7493d2462925fe24e23f1ba03bedfdb579ab6810` includes parametric members. The original handrail generator and its pure dependencies are vendored with the licence notice; SHA-256 hashes match the pinned checkout. Studio's bounded adapter executes that generator and stores selectable rail, post and toeboard mesh forms in canonical geometry. Focused tests cover parameter rebuild, validation, scoped removal, JSON persistence and GLB nodes. Source-specific dimension handles and the other member families remain open. |
| [Open Parametric Assets](https://github.com/rftlstudio/open-parametric-assets) | Repository identifies Apache-2.0 code and CC-BY-4.0 data, with parametric furniture and equipment examples. Assumption: this is the requested resource. No assets or code imported in this review; pin a revision and verify notices and per-asset provenance before integration. |
| Monuments of India and ProceduralBuildingsThreeJS | Status is recorded in the rows above. Reusable source assemblies and broader source component extraction remain incomplete. |
| IfcOpenShell | The pinned Python wall generator creates an IFC extrusion from a closed profile, converts input dimensions to model units and applies clipping separately. This is a reference for IFC interchange, with no runtime adapter in Studio. [Wall generator and licence header](https://raw.githubusercontent.com/IfcOpenShell/IfcOpenShell/v0.8.0/src/ifcopenshell-python/ifcopenshell/api/geometry/add_wall_representation.py) |
| Archipack | The Blender stair generator distributes a total rise across a calculated tread count and builds geometry for each run. Its source header identifies GPL-2.0-or-later. Studio uses its own stair implementation. [Stair generator and licence header](https://raw.githubusercontent.com/s-leger/archipack/master/archipack_stair.py) |
| [ShapeML](https://github.com/stefalie/shapeml) | Procedural split and repetition ideas informed independent facade grammar. | GPL-3.0 code is not copied into this project. Any distribution of adapted code requires analysis of GPL obligations; AI-specific terms not separately established. |

### Optional mesh-generation research

- TRELLIS.2 turns an image into a textured mesh. Microsoft documents Linux testing, an NVIDIA GPU with at least 24 GB of memory, MIT terms for the code and weights, and separate terms for some rendering dependencies. Compatibility and generated output have yet to be verified in Studio. [TRELLIS.2 upstream](https://github.com/microsoft/TRELLIS.2)
- Hunyuan3D 2.1 separates shape and paint stages. Tencent documents 10 GB of VRAM for shape and 29 GB for the combined pipeline. Its licence limits territory and use of output. Compatibility and generated output have yet to be verified in Studio. [Hunyuan3D 2.1 upstream](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1), [licence](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1/blob/main/LICENSE)
- Studio's validated construction programs and reusable geometry remain the available generation path. An imported mesh would record the source and available usage rights. Editable construction parameters would require a separate canonical definition.

## Use and reuse of architectural references

- Archnet lists CC BY-NC 4.0 for eligible material and identifies additional restrictions for some collections. Studio ships no Archnet images or text. [Archnet terms](https://next.archnet.org/pages/terms).
- The Smithsonian scan endpoint rejected access during this audit. The Library of Congress catalog identifies the nineteenth-century work. Any future use of a scan or plate needs the specific item's rights statement. [Library of Congress catalog](https://www.loc.gov/pictures/item/04011692/).
- NPS states that material created for HABS, HAER or HALS is in the public domain. Check rights for the individual record, especially donated material, before placing a drawing in the held-out set. No record has been added yet. [NPS collection](https://www.nps.gov/subjects/heritagedocumentation/collection.htm).
- The venue concepts use original descriptions and modelling instructions for seating, spectator circulation, accessible viewing, and distinct room and stage programs. The sources are reading references. Studio ships no excerpts, drawings, or compliance tables from them. [FIFA stadium guidelines](https://football-technology.fifa.com/innovation/stadium-guidelines), [U.S. Access Board assembly areas](https://www.access-board.gov/ada/), [WBDG auditorium](https://legacy.wbdg.org/space-types/auditorium).
- **Japanese timber traditions profile, 2026-12-07:** the Met's Genji exhibition gallery describes selected Heian shinden examples with post-and-lintel construction, open plans and movable partitions; the Met Shōin Room documents a specific early-modern room with tatami and sliding fusuma; Smarthistory's Tōdai-ji article discusses Japanese timber craft and complex joints. These are reading references for the original Studio profile, not copied text or an exhaustive description of Japanese architecture. [Met, Shinden architecture](https://www.metmuseum.org/exhibitions/listings/2019/tale-of-genji/exhibition-galleries), [Met, Shōin Room](https://www.metmuseum.org/art/collection/search/640986), [Smarthistory, Tōdai-ji](https://smarthistory.org/todai-ji/).

## Sourced knowledge and Studio heuristics

- **Sourced:** AAT ids, labels and hierarchy; precedent names, places, dates and Wikidata ids.
- **Studio's own reading of those buildings:** precedent `strategies` (strategy, goal, the side treatments `apply` and the elements it suggests). These are not quotations.
- **Studio heuristics, not sourced:** most style profiles, principles, concept definitions, side development rules, retrieval weights and design checks. The Japanese timber profile is a narrow source-linked exception; its modelling instructions remain Studio-authored guidance.

The UI shows AAT terms with their attribution, and precedents with their Wikidata id, so the student can follow them up.

## Runtime use verified in Studio

- Getty AAT preferred and alternate labels expand the phrase index in [knowledge.ts](../src/lib/architecture/knowledge.ts). The local retrieval suite checks synonyms outside Studio's editorial vocabulary. Recognition and editing receive a bounded terminology digest, and selection explanations show the AAT attribution.
- [develop.ts](../src/lib/vision/develop.ts) retrieves precedent strategies and applies them to sides left open by a reference and the user's brief. The [precedent tests](../tests/unit/architecture/precedents.test.ts) compare the side and its resulting openings with retrieval enabled and disabled. WikiArch helps identify cases for the curated library. Wikidata identifies the buildings, and the actionable strategy text is authored in Studio.
- ArchLogicRAG informed the design-logic retrieval approach. Styles in Stone supported provenance checks. MonuMAI informed the vocabulary checklist. ProceduralBuildingsThreeJS, ShapeML, Arch Generator and the Autodesk standards served as development references. The star-and-cross screen is a local implementation informed by the Islamic Patterns study.
- Archnet and The Grammar of Ornament have no runtime integration. The four deterministic visual benchmarks verify geometry from authored plans. They provide no measurement of live interpretation of an unfamiliar reference.
- [Assembly concepts](../src/lib/architecture/concepts/assemblies.ts) add planning relationships, geometry mappings and review checks for stadiums, cinemas and performing arts theatres. A seating block maps to an executable component. A vomitory maps to a hosted opening coordinated with an aisle and passage. Retrieval tests verify the mappings are included in the prompt digest. The held-out retrieval comparison still requires live evaluation after the gate.
- **Monuments of India catalogue, 2026-12-06:** The [upstream repository](https://github.com/amananandrai/monuments-of-india/tree/367d134e375ae20100b2e9b9c0726a014dfe02b4) is pinned at `367d134e375ae20100b2e9b9c0726a014dfe02b4`. Its MIT-licensed code and documentation include 225 metadata records; the notice is reproduced in [MONUMENTS-OF-INDIA-LICENSE.txt](../src/lib/architecture/data/MONUMENTS-OF-INDIA-LICENSE.txt). A static parser extracts only names, location, style, material, date and literal component names; 54 records have explicit part lists in the patterns currently extracted. Upstream model-building code is bundled; separately licensed external texture, map and font assets are not. Records are attributed source observations, not independently verified historical facts or measurements; named components are linked only to existing Studio concepts that match. [Importer](../scripts/import-monument-catalogue.mjs) rejects a checkout at a different revision. Individual source-file completeness, independently verified accuracy, reconstruction fidelity, and live-model usefulness remain open.
- **Actual Taj dome shell:** The upstream `helpers.js`, `surface.js`, `anatomy.js` and `detail.js` are vendored unchanged at [vendor/monuments](../src/lib/architecture/vendor/monuments) under the same MIT notice. Studio executes `onionDome` with the same `crown: false, neck: false` options used in the upstream Taj builder. The separately constructed crown, drum and finial are not included. [Adapter](../src/lib/architecture/taj-dome.ts) converts its triangles to a canonical mesh. This is one part, not the complete Taj model or a general monument importer.
- **Source builder audit:** The pinned builders and their JavaScript dependencies are vendored without upstream textures, maps or fonts. The [low-detail audit](monument-low-detail-audit.json) and [high-detail audit](monument-high-detail-audit.json) ran all 225 builders through the shared scene index with a stub canvas and a bounded single Node process; these check construction and estimated resource counts, not visual accuracy. A synthetic Red Fort journey has exercised the persisted source descriptor and interactive viewer. Full canonical editing and per-monument visual/export acceptance remain open. The byte count estimates geometry buffers and base-level textures, not total browser memory; budget checks occur after a builder has allocated its scene.

## AAT concepts without an exact match

Left out rather than guessed:

- dome-drum
- chhajja
- trefoil-arch
- hemispherical-dome
- column-base
- double-skin-facade
- gridshell
- curved-wall
- exposed-concrete

Early wrong matches were caught and fixed by using exact qualified labels:

- drums matched membranophones;
- pinnacles matched landforms;
- shafts matched a vehicle part;
- curtain walls matched fortification.
