# Studio mesh asset sources

## Bundled

[Mid Century Lounge Chair](https://polyhaven.com/a/mid_century_lounge_chair) by Kuutti Siitonen, [CC0 1.0](https://polyhaven.com/license). Studio checked the published glTF, buffer and three image hashes, embedded them in one GLB and resized its maps to 512 px. The GLB is 306,240 bytes and its index accessor contains 18,444 indices for 6,148 triangles. The bundled SHA-256 is `e975835748688e8d3c033b80b89d08e12385de83d9b8d889f2a0327daa39a852`.

The canonical lounge-chair component controls placement and dimensions. A high-fidelity material view loads the local GLB only where that component is present. Repeated chairs share the geometry and PBR material. Lower detail levels and failed fetches use the procedural chair.

## Sources reviewed for further coverage

Licence review checked on 2026-12-07. The Poly Haven model pages below are covered by its library-wide CC0 terms; the linked Kenney kit pages and OpenGameArt Building Kit record list CC0 for those specific kits. These are individually identified candidates, not bundled assets. A later import must still record its exact downloaded file and licence notice. None of these candidates is included in the current download.

| Family | Candidate and licence | Studio geometry today |
| --- | --- | --- |
| Furniture | [Wooden Table 02](https://polyhaven.com/a/wooden_table_02), CC0 | Parametric tables, desks, stools and beds |
| Shelving | [Steel Frame Shelves 03](https://polyhaven.com/a/steel_frame_shelves_03), CC0 | Parametric shelf bays with generated books |
| Books and accessories | [Decorative Book Set 01](https://polyhaven.com/a/decorative_book_set_01), CC0 including the cover designs | Procedural spines with varied dimensions |
| Kitchen equipment | [Electric Stove](https://polyhaven.com/a/electric_stove), CC0 | Parametric sink, worktop, hob and cabinetry |
| Sanitary fixtures | [Kenney Furniture Kit](https://kenney.nl/assets/furniture-kit), kit-level CC0 | Parametric WC and washbasin |
| Lighting and ceilings | [Industrial Wall Lamp](https://polyhaven.com/a/industrial_wall_lamp) and [Ceiling Fan](https://polyhaven.com/a/ceiling_fan), CC0 | Pendants, acoustic baffles, soffits and ceiling finishes |
| Doors and windows | [Kenney Building Kit](https://opengameart.org/content/building-kit), kit-level listing, and [Rough Pine Door](https://polyhaven.com/a/rough_pine_door), CC0 finish texture | Editable semantic opening, leaf, frame, glass, sill and reveal |
| Architectural ornament | [Gothic Statue](https://polyhaven.com/a/gothic_statue), CC0 | Style-dependent façade grammar and parametric historic components |
| Trees and vegetation | [Tree Small 02](https://polyhaven.com/a/tree_small_02), CC0, and [Kenney Nature Kit](https://kenney.nl/assets/nature-kit), kit-level CC0 | Procedural trees and planter assemblies |
| Landscape furniture | [Wooden Picnic Table](https://polyhaven.com/a/wooden_picnic_table), CC0 | Parametric benches and landscape assemblies |
| Human-scale references | [Kenney Animated Characters Retro](https://kenney.nl/assets/animated-characters-retro), kit-level CC0 | Eye-height views and dimensioned furnishings |
| Specialised equipment | [Modular Airduct Rectangular 01](https://polyhaven.com/a/modular_airduct_rectangular_01), CC0 | Parametric fixtures and user-defined assemblies |

External mesh generation remains an optional authoring route. The canonical indexed mesh form stores geometry and provenance from an authored source. TRELLIS.2 documents Linux testing and an NVIDIA GPU with at least 24 GB of memory. Studio did not benchmark model quality, processing time or total cost on compatible hardware. This release has no mesh generation provider or runtime network dependency for assets. [TRELLIS.2 upstream](https://github.com/microsoft/TRELLIS.2)
