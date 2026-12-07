# Studio exterior and vector drawing review

The deterministic knowledge-path benchmark is documented in [offline vocabulary-to-geometry execution](vocabulary-execution.md).

The drawing sets and views use the editable models compiled from the offline benchmark plans. In Studio, the technical drawing preset includes exterior studies by default. It exports measured plans, elevations and sections alongside the façade palette, vector-tone hidden-line perspective and concept diagram. Multi-storey models also get exploded axonometrics. Site boundaries and north data come from supplied evidence when available. Paper scale is fixed only when selected in the export settings.

- [Exterior review, school through hospital](exterior-review-1.jpg)
- [Exterior review, museum through courthouse](exterior-review-2.jpg)
- [Vector page review, school through hospital](vector-review-1.jpg)
- [Vector page review, museum through courthouse](vector-review-2.jpg)
- [Page verification](vector-verification.json)
- [Model dimensions, findings and individual frame timings](report.json)
- [Editable school model](O-tropical.model.json) and [SVG perspective](O-tropical.perspective.svg). Each case has files with the same suffixes alongside its PDF.

| Benchmark | Vector drawing set | Exterior | Aerial | Façade detail |
| --- | --- | --- | --- | --- |
| Tropical school | [PDF](O-tropical.vector.pdf) | [View](O-tropical.perspective.jpg) | [View](O-tropical.aerial.jpg) | [View](O-tropical.detail.jpg) |
| Public library | [PDF](P-plan-elevation-furnished.vector.pdf) | [View](P-plan-elevation-furnished.perspective.jpg) | [View](P-plan-elevation-furnished.aerial.jpg) | [View](P-plan-elevation-furnished.detail.jpg) |
| Courtyard mosque | [PDF](F-courtyard.vector.pdf) | [View](F-courtyard.perspective.jpg) | [View](F-courtyard.aerial.jpg) | [View](F-courtyard.detail.jpg) |
| Contemporary villa | [PDF](H-adaptive.vector.pdf) | [View](H-adaptive.perspective.jpg) | [View](H-adaptive.aerial.jpg) | [View](H-adaptive.detail.jpg) |
| Mixed-use block | [PDF](mixed-use-complex.vector.pdf) | [View](mixed-use-complex.perspective.jpg) | [View](mixed-use-complex.aerial.jpg) | [View](mixed-use-complex.detail.jpg) |
| Hospital | [PDF](multistorey-hospital.vector.pdf) | [View](multistorey-hospital.perspective.jpg) | [View](multistorey-hospital.aerial.jpg) | [View](multistorey-hospital.detail.jpg) |
| Museum | [PDF](interlocking-shell-museum.vector.pdf) | [View](interlocking-shell-museum.perspective.jpg) | [View](interlocking-shell-museum.aerial.jpg) | [View](interlocking-shell-museum.detail.jpg) |
| Airport terminal | [PDF](airport-terminal.vector.pdf) | [View](airport-terminal.perspective.jpg) | [View](airport-terminal.aerial.jpg) | [View](airport-terminal.detail.jpg) |
| Stadium | [PDF](football-stadium.vector.pdf) | [View](football-stadium.perspective.jpg) | [View](football-stadium.aerial.jpg) | [View](football-stadium.detail.jpg) |
| Historical palace | [PDF](historical-palace.vector.pdf) | [View](historical-palace.perspective.jpg) | [View](historical-palace.aerial.jpg) | [View](historical-palace.detail.jpg) |
| Cultural centre | [PDF](organic-cultural-centre.vector.pdf) | [View](organic-cultural-centre.perspective.jpg) | [View](organic-cultural-centre.aerial.jpg) | [View](organic-cultural-centre.detail.jpg) |
| District courthouse | [PDF](district-courthouse.vector.pdf) | [View](district-courthouse.perspective.jpg) | [View](district-courthouse.aerial.jpg) | [View](district-courthouse.detail.jpg) |

## Architectural review

The school shows a sheltered arrival, repeated classroom bays, higher screens, a standing-seam roof and shaded outdoor plots. The library's taller reading-room openings and street garden establish a public face. The entry now has a dimensioned canopy aligned with its glazed door and forecourt; the long brick bays remain uniform. The courthouse uses a setback upper volume, a masonry base and a portico to mark public arrival. The upper wall still reads as a single repeated band, and the back-of-house approach needs fuller development.

The mosque and palace express their hierarchies through court and dome assemblies. The museum and cultural centre show different shell and envelope strategies, with shell supports and shell-to-ground junctions still requiring design review. The airport and stadium express their spans in elevation and section. The exterior vector projection retains spectator tiers and omits individual seat lines at building scale. The hospital's updated arrival canopy, limestone base and shaded ward bays are visible across the exterior views and sheets. The villa and mixed-use study still need stronger frontage and site resolution.

The deterministic inspection reports modeled entrances, shade and site resolution alongside the existing façade rhythm, massing, roof and support checks. Its geometric shading check uses the stated climate and modeled façade. Solar performance still requires orientation, location and a dedicated analysis. The inspection is conceptual and does not certify structure, accessibility or egress. [AIA Design for Energy](https://www.aia.org/design-excellence/aia-framework-for-design-excellence/energy)

## Library entrance refinement

The original [public-library perspective](P-plan-elevation-furnished.perspective.jpg) showed the entrance without a legible shelter. The updated [perspective](library-entry-refinement/public-library.perspective.jpg), [aerial](library-entry-refinement/public-library.aerial.jpg), [façade detail](library-entry-refinement/public-library.detail.jpg), [street view](library-entry-refinement/public-library.street-level.jpg), [vector PDF](library-entry-refinement/public-library.vector.pdf) and [inspection and camera report](library-entry-refinement/report.json) come from the same canonical benchmark plan. Its canopy is 4.8 m wide, projects 3.5 m, rises 3.6 m and uses two supports. The geometry check confirms its footprint fits the forecourt, with a 0.3 m overlap into the wall plane for attachment. The two 2.8 m street trees were moved 1.5 m west; their conservative component bounds leave 0.96 m horizontal clearance to the canopy. The exterior inspection records one note about five windows with atypical proportions; it records no error- or issue-severity finding. The model still needs additional façade articulation and site refinement.

## Remaining acceptance

The benchmarks exercise the compiler, viewport and export from authored plans. Generation of equally developed architectures from unfamiliar briefs remains unverified. Drawing sets include the model-linked vector studies shown above. Registered reference overlays and directive-wide coverage across every typology, style and construction system remain incomplete. Renders are local software WebGL outputs, and the visual goal of convincing developed architecture is still unmet in several façades, structural junctions and site approaches. The live Luna library evaluation was held.
