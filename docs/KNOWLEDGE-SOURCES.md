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
| ShapeML | 5875a85474c7 | GPL-3.0 | rejected | Read as a reference for shape-grammar split and repeat rules, stepped ledges and voussoir rings. GPL code is incompatible with Studio and is not used. Studio's own façade grammar (`src/lib/geometry/facade.ts`) applies the ideas: bays between solid stretches, a corbelled cornice of stepped bands, voussoirs that alternate in projection around a keystone. |
| arch_generator | 89215e3e1d86 | GPL-3.0 | rejected | GPL; read as a reference only. The idea of arch outlines as profile functions, with a semicircular extrados over cusped arches, is reimplemented in `facade.ts`. |
| monuments-of-india (`amananandrai`) | GitHub ref, audited 2026-12-05 | MIT (code); external textures/assets carry own licences | dev-only | Studied for procedural stepped plinth, shikhara, and monument composition recipes. Reimplemented independently in Studio's `ConstructionPlan` DSL without third-party assets. |
| buildingSMART `bSDD` & `IFC4.x-specification-models` | audited 2026-12-05 | CC BY-ND 4.0 / buildingSMART International Ltd terms | dev-only | Used strictly as domain reference for `IfcSite → IfcBuilding → IfcBuildingStorey → IfcSpace` containment, `IfcRelSpaceBoundary`, structural load paths, and component classification. No modified specification files redistributed; Studio keeps its canonical `Geometry` model. |
| GNI-BIM-Dataset (`ZijianWang-ZW/GNI-BIM-Dataset`) | audited 2026-12-05 | CC BY 4.0 (TUM Georg Nemetschek Institute) | dev-only | Studied architectural component semantics, spatial containment, and core-to-room adjacency patterns; no raw IFC files shipped in production. |
| IFC-Bench (`SiloLink/ifc-bench` / `sylvainHellin/ifc-bench`) | audited 2026-12-05 | CC BY 4.0 | dev-only | Studied spatial query/containment reasoning benchmarks (`src/lib/architecture/reference-index.ts`); no proprietary SiloLink service used. |
| BuildingNet (`buildingnet/buildingnet_dataset`) | audited 2026-12-05 | Non-commercial research agreement only | rejected | Not shipped due to non-commercial restriction; architectural part-segmentation taxonomy (roof, facade, balcony, pier, entrance canopy) informed Studio's component role audit only. |
| Open Heritage 3D (`openheritage3d.org`) | audited 2026-12-05 | Per-dataset Creative Commons (CC BY / CC BY-NC, varies by owner) | dev-only | Not bulk-bundled. Direct import allowed only on explicit user request where the specific item's licence permits. |
| `Funes-World/open-3d-architecture-dataset` | audited 2026-12-05 | CC BY-NC 4.0 | rejected | Non-commercial research terms preclude shipping in Studio's production app. |
| `bilol-makhmudov/monuments` | audited 2026-12-05 | CC BY-SA 4.0 | rejected | ShareAlike terms incompatible with Studio; metadata studied at development time only. |
| Sketchfab Download API | audited 2026-12-05 | Per-asset Creative Commons (CC BY / CC0 / CC BY-NC, API-gated) | dev-only | No bundled assets; optional future user-initiated import only where per-asset licence and user permissions allow. |
| MIT OpenCourseWare (`ocw.mit.edu`) Architecture | audited 2026-12-05 | CC BY-NC-SA 4.0 | dev-only | Pedagogical architecture structure and tectonic theory consulted as reference only; no copyrighted texts redistributed. |
| islamic-patterns | 6b3815b6757c | MIT | independent implementation | The star-and-cross screen (`pattern: "star-cross"`) is Studio's own octagram and cross geometry; the girih code was not ported. |
| Autodesk Open Architecture Standards | e54861c10999 | Apache-2.0 | dev-only | Its agent skills for core, geometry, layout, program, render and extensions were read. Nothing is adapted yet; if it is, the Apache-2.0 notice goes in LICENSES.md. |

## Use and reuse of architectural references

- Archnet lists CC BY-NC 4.0 for eligible material and identifies additional restrictions for some collections. Studio ships no Archnet images or text. [Archnet terms](https://next.archnet.org/pages/terms).
- The Smithsonian scan endpoint rejected access during this audit. The Library of Congress catalog identifies the nineteenth-century work. Any future use of a scan or plate needs the specific item's rights statement. [Library of Congress catalog](https://www.loc.gov/pictures/item/04011692/).
- NPS states that material created for HABS, HAER or HALS is in the public domain. Check rights for the individual record, especially donated material, before placing a drawing in the held-out set. No record has been added yet. [NPS collection](https://www.nps.gov/subjects/heritagedocumentation/collection.htm).
- The venue concepts use original descriptions and modelling instructions for seating, spectator circulation, accessible viewing, and distinct room and stage programs. The sources are reading references. Studio ships no excerpts, drawings, or compliance tables from them. [FIFA stadium guidelines](https://football-technology.fifa.com/innovation/stadium-guidelines), [U.S. Access Board assembly areas](https://www.access-board.gov/ada/), [WBDG auditorium](https://legacy.wbdg.org/space-types/auditorium).

## Sourced knowledge and Studio heuristics

- **Sourced:** AAT ids, labels and hierarchy; precedent names, places, dates and Wikidata ids.
- **Studio's own reading of those buildings:** precedent `strategies` (strategy, goal, the side treatments `apply` and the elements it suggests). These are not quotations.
- **Studio heuristics, not sourced:** style profiles, principles, concept definitions, side development rules, retrieval weights and design checks.

The UI shows AAT terms with their attribution, and precedents with their Wikidata id, so the student can follow them up.

## Runtime use verified in Studio

- Getty AAT preferred and alternate labels expand the phrase index in [knowledge.ts](../src/lib/architecture/knowledge.ts). The local retrieval suite checks synonyms outside Studio's editorial vocabulary. Recognition and editing receive a bounded terminology digest, and selection explanations show the AAT attribution.
- [develop.ts](../src/lib/vision/develop.ts) retrieves precedent strategies and applies them to sides left open by a reference and the user's brief. The [precedent tests](../tests/unit/architecture/precedents.test.ts) compare the side and its resulting openings with retrieval enabled and disabled. WikiArch helps identify cases for the curated library. Wikidata identifies the buildings, and the actionable strategy text is authored in Studio.
- ArchLogicRAG informed the design-logic retrieval approach. Styles in Stone supported provenance checks. MonuMAI informed the vocabulary checklist. ProceduralBuildingsThreeJS, ShapeML, Arch Generator and the Autodesk standards served as development references. The star-and-cross screen is a local implementation informed by the Islamic Patterns study.
- Archnet and The Grammar of Ornament have no runtime integration. The four deterministic visual benchmarks verify geometry from authored plans. They provide no measurement of live interpretation of an unfamiliar reference.
- [Assembly concepts](../src/lib/architecture/concepts/assemblies.ts) add planning relationships, geometry mappings and review checks for stadiums, cinemas and performing arts theatres. A seating block maps to an executable component. A vomitory maps to a hosted opening coordinated with an aisle and passage. Retrieval tests verify the mappings are included in the prompt digest. The held-out retrieval comparison still requires live evaluation after the gate.
- **Monuments of India catalogue, 2026-12-06:** The [upstream repository](https://github.com/amananandrai/monuments-of-india/tree/367d134e375ae20100b2e9b9c0726a014dfe02b4) is pinned at `367d134e375ae20100b2e9b9c0726a014dfe02b4`. Its MIT-licensed code and documentation include 225 metadata records; the notice is reproduced in [MONUMENTS-OF-INDIA-LICENSE.txt](../src/lib/architecture/data/MONUMENTS-OF-INDIA-LICENSE.txt). A static parser extracts only names, location, style, material, date and literal component names; 54 records have explicit part lists in the patterns currently extracted. No upstream model, texture, map or font is bundled. Records are attributed source observations, not independently verified historical facts or measurements; named components are linked only to existing Studio concepts that match. [Importer](../scripts/import-monument-catalogue.mjs) rejects a checkout at a different revision. Individual source-file completeness, independently verified accuracy, reconstruction fidelity, and live-model usefulness remain open.
- **Actual Taj dome shell:** The upstream `helpers.js`, `surface.js`, `anatomy.js` and `detail.js` are vendored unchanged at [vendor/monuments](../src/lib/architecture/vendor/monuments) under the same MIT notice. Studio executes `onionDome` with the same `crown: false, neck: false` options used in the upstream Taj builder. The separately constructed crown, drum and finial are not included. [Adapter](../src/lib/architecture/taj-dome.ts) converts its triangles to a canonical mesh. This is one part, not the complete Taj model or a general monument importer.
- **Source builder audit:** The pinned builders and their JavaScript dependencies are vendored without upstream textures, maps or fonts. The [low-detail audit](monument-low-detail-audit.json) ran all 225 builders through the shared scene index with a stub canvas and a bounded single Node process; it checks construction and estimated resource counts, not visual accuracy. The index retains source part markers and attributes but is not yet connected to persisted artifacts or an interactive viewer. Its byte count estimates geometry buffers and base-level textures, not total browser memory; budget checks occur after a builder has allocated its scene.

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
