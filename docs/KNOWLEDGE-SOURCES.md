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
| islamic-patterns | 6b3815b6757c | MIT | independent implementation | The star-and-cross screen (`pattern: "star-cross"`) is Studio's own octagram and cross geometry; the girih code was not ported. |
| Autodesk Open Architecture Standards | e54861c10999 | Apache-2.0 | dev-only | Its agent skills for core, geometry, layout, program, render and extensions were read. Nothing is adapted yet; if it is, the Apache-2.0 notice goes in LICENSES.md. |

## Not investigated in this phase

These resources were not opened, so nothing from them is in Studio. The notes record what must be checked before any use.

- **Archnet**: before any use, check its terms of use for reuse of text and images. No content is used.
- **The Grammar of Ornament** (Owen Jones, 1856): the work is in the public domain, but modern scans can carry their own terms. Check the specific scan's terms before using any plate as a reference for ornament motifs. Nothing is used.
- **HABS/HAER/HALS** (Library of Congress): these are generally US government works. Check each record's rights statement before using measured drawings for benchmark proportions. Nothing is used.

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
