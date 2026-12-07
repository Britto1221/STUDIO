# Studio drawing and model detail review

The offline drawing check used a two-storey residence, a curvilinear school, a courtyard mosque, a four-storey apartment model and a furnished L-shaped library. The residence's technical PDF contains 11 A3 landscape pages. A PDF content-stream check found zero raster draw operations and independently measured the 12.30 m exterior dimension at 123.000 mm and the 5 m scale bar at 50.000 mm. Both checks use the printed 1:100 scale. The furnished residence and library use vector plan and section sheets and add two raster sectional perspectives each.

The gable regression crosses both slopes with the cut facing in either direction. The test verifies an 8 m total horizontal roof trace and a 6 m trace after a 2 m opening crosses the ridge. The four-storey section checks that the adjacent slabs remain solid and that none of the three upper slabs bridges its stairwell. The furnished plan shows actual chair and table linework from the editable component meshes.

## Visual review

The harness rendered an exterior, an interior, an aerial and a façade detail for each scene in local Chromium with SwiftShader at 1152 × 720. Times cover model compilation, scene preparation, raster rendering and JPEG capture. The first scene also includes the one-time load of the local environments. Triangle counts include repeated instances and exclude the viewer ground. These measurements describe the software renderer on this host.

| Scene | Model triangles | Capture time per view | Observed evidence and remaining gaps |
| --- | ---: | ---: | --- |
| Furnished two-storey residence | 12,520 | 13.0–36.3 s | The roof, porch, pergola, beds and stairwell read in the exterior and sectional perspective. The eye-level camera faces a nearby partition and crops the desk. The site reads as an isolated model. House N documents a more developed transition between house, semi-outdoor space and garden. [House N](https://www.archdaily.com/7484/house-n-sou-fujimoto) |
| Tropical school | 17,628 | 11.4–26.5 s | Overhangs, verandah posts and louvres read in the exterior. The interior remains an empty hall, with finish and lighting that do little to explain the intended ventilation strategy. Gando documents how a raised roof and ventilated ceiling make the climate strategy visible in section. [Gando Primary School](https://www.archdaily.com/785955/primary-school-in-gando-kere-architecture) |
| Historical palace | 60,316 | 15.6–29.1 s | The first capture exposed a 36 m dome springing radius from interpreting a 4.5 m request as a preset multiplier. The corrected scene seats a proportioned dome on a drum and raises the corner chhatris to the roof. Long blank façades and limited ornament remain. The Taj Mahal reference documents the hierarchy of domes, arches, inlay and landscape. [UNESCO Taj Mahal](https://whc.unesco.org/en/list/252/) |
| Organic cultural centre | 45,568 | 14.6–29.6 s | Panel lines and curvature are visible at façade detail, but the shell reads as a cover over a generic glazed hall. The Heydar Aliyev Centre demonstrates continuity between plaza, entrances and interior circulation. [Zaha Hadid Architects](https://www.zha.com/projects/architecture/heydar-aliyev-centre/) |
| Furnished L-shaped library | 32,552 | 5.2–7.4 s | Reading tables, chair frames and populated bookcases read across the plan and interior. The layout and section still lack the acoustic, daylight and spatial hierarchy of a developed public library. [Snøhetta Calgary Central Library](https://www.snohetta.com/projects/calgary-central-library) |

## Evidence and remaining acceptance work

The local evidence directory is `test-results/studio-detail-acceptance`. It contains the fixed-scale PDFs, furnished PDF exports, rendered drawing pages, individual image views and per-image JSON measurements. The corrected palace frames and metrics are in `historical-corrected`.

The five scenes still fall short of the visual target. The next offline checks need device measurements on mobile, interior camera and lighting corrections, enclosure and circulation detail, and convergence and denoising comparisons in the product's still renderer. The fixture render harness uses known architectural inputs. The generation and chat workflows require their own acceptance evidence. The [knowledge source inventory](../KNOWLEDGE-SOURCES.md) records the current mesh-generation and asset licence research. There were no live provider calls during this review.
