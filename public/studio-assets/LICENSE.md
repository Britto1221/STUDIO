# Studio mesh asset sources

## Kenney Tree Default

`kenney-tree.glb` is the 6,852-byte Tree Default from the [Kenney Nature Kit](https://kenney.nl/assets/nature-kit), credited as CC0 1.0 by the publisher and the [individual asset mirror](https://3d.verdagris.com/assets/tree-default). It contains 114 triangles across two material primitives. Studio retains the original GLB SHA-256 `24c5ceac2da9d0bd177f65cff682f5a147747e704ad37d76a60bc7e9668f7a8c`. The developed material preview lazily decodes the mesh, fits it to the editable tree dimensions, and uses muted bark and leaf colours. The other detail levels and vector views use procedural trees, including denser foliage in the high-fidelity perspective.

`kenney-plant-bush.glb` is the 3,448-byte [Plant Bush](https://3d.verdagris.com/assets/plant-bush), from the same CC0 1.0 kit. It has one material primitive and 32 triangles. Studio retains SHA-256 `a0ee683127bda793cf789ca603e66ee3fbac026d08cd64d55fba960e7910edcb`. The lightweight preview uses the dimensioned, instanced mesh. Drawings and final renders use its editable procedural counterpart.

## Bundled

[Mid Century Lounge Chair](https://polyhaven.com/a/mid_century_lounge_chair) by Kuutti Siitonen, [CC0 1.0](https://polyhaven.com/license). Studio checked the published glTF, buffer and three image hashes, embedded them in one GLB and resized its maps to 512 px. The GLB is 306,240 bytes and its index accessor contains 18,444 indices for 6,148 triangles. The bundled SHA-256 is `e975835748688e8d3c033b80b89d08e12385de83d9b8d889f2a0327daa39a852`.

The canonical lounge-chair component controls placement and dimensions. A high-fidelity material view loads the local GLB only where that component is present. Repeated chairs share the geometry and PBR material. Lower detail levels and failed fetches use the procedural chair.

## Sources reviewed for further coverage

Licence review checked on 2026-12-07. Poly Haven covers the models below under its library-wide CC0 terms. The linked Kenney kit pages and OpenGameArt Building Kit record list CC0 for those specific kits. Studio imports Tree Default and Plant Bush from the nature kit. Each future import should retain the exact downloaded file and licence notice.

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
| Trees and vegetation | [Tree Small 02](https://polyhaven.com/a/tree_small_02), CC0, and [Kenney Nature Kit](https://kenney.nl/assets/nature-kit), kit-level CC0 | Compact Tree Default GLB, procedural trees and planter assemblies |
| Landscape furniture | [Wooden Picnic Table](https://polyhaven.com/a/wooden_picnic_table), CC0 | Parametric benches and landscape assemblies |
| Human-scale references | [Kenney Animated Characters Retro](https://kenney.nl/assets/animated-characters-retro), kit-level CC0 | Eye-height views and dimensioned furnishings |
| Specialised equipment | [Modular Airduct Rectangular 01](https://polyhaven.com/a/modular_airduct_rectangular_01), CC0 | Parametric fixtures and user-defined assemblies |

External mesh generation remains an optional authoring route. The canonical indexed mesh form stores geometry and provenance from an authored source. TRELLIS.2 documents Linux testing and an NVIDIA GPU with at least 24 GB of memory. Studio did not benchmark model quality, processing time or total cost on compatible hardware. This release has no mesh generation provider or runtime network dependency for assets. [TRELLIS.2 upstream](https://github.com/microsoft/TRELLIS.2)
