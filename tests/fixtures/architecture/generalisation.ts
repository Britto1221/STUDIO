import { ConstructionPlan } from "@/lib/vision/construction-schema";

export type GeneralisationCase = {
  id: string;
  label: string;
  description: string;
  plan: ConstructionPlan;
};

export const heldOutGeneralisationCases: GeneralisationCase[] = [
  {
    id: "asymmetric-suspended-stadium",
    label: "Asymmetric Crescent Arena with Suspended Canopy",
    description: "Stepped asymmetric single-sided crescent bowl covered by a cantilevered mast-supported tension canopy segment.",
    plan: ConstructionPlan.parse({
      title: "Crescent Athletic Bowl",
      references: [],
      levels: [{
        name: "Field Deck",
        height: 4,
        slabThickness: 0.35,
        perimeter: [
          { at: [-44, -24], thickness: 0.35 },
          { at: [30, -24], thickness: 0.35 },
          { at: [30, 24], thickness: 0.35 },
          { at: [-44, 24], thickness: 0.35 },
        ],
      }],
      roof: { kind: "none", pitchDeg: 0 },
      materials: { floor: "#4e7a48", walls: "#d8d3c9", ceiling: "#ece8df", roof: "#67727d" },
      components: [
        { type: "seating", label: "West Crescent Tier", level: 0, offset: 0.4, at: [-16, 0], rotation: 90, ring: 22, sweep: 110, rows: 9, rowSpacing: 0.85, stepHeight: 0.42, seatSpacing: 0.65, aisleWidth: 1.2, finish: { material: "concrete" } },
      ],
      forms: [
        { id: "mast-north", label: "Suspension Mast N", role: "tower", kind: "extrude", level: 0, outline: [[-34, 14], [-32.6, 14], [-32.6, 15.4], [-34, 15.4]], height: 26, taper: 0.5, finish: { material: "metal" } },
        { id: "mast-south", label: "Suspension Mast S", role: "tower", kind: "extrude", level: 0, outline: [[-34, -15.4], [-32.6, -15.4], [-32.6, -14], [-34, -14]], height: 26, taper: 0.5, finish: { material: "metal" } },
        {
          id: "crescent-canopy", label: "Suspended Roof Canopy", role: "shell", kind: "revolve",
          level: 0, offset: 14, center: [-10, 0], angle: 120, startAngle: -150, thickness: 0.25,
          profile: [[14, 3], [24, 1.5], [32, 0]], finish: { material: "copper" },
        },
        {
          id: "stay-cable-n", label: "North Suspension Stay", role: "truss", kind: "sweep",
          level: 0, offset: 25.5, curve: "polyline", points: [[-33.3, 14.7], [-22, 10]], elevations: [0, -9.2], width: 0.16, height: 0.16, finish: { material: "metal" },
        },
        {
          id: "stay-cable-s", label: "South Suspension Stay", role: "truss", kind: "sweep",
          level: 0, offset: 25.5, curve: "polyline", points: [[-33.3, -14.7], [-22, -10]], elevations: [0, -9.2], width: 0.16, height: 0.16, finish: { material: "metal" },
        },
      ],
      assumptions: [],
    }),
  },
  {
    id: "interlocking-shell-museum",
    label: "Interlocking Clipped Shell Museum",
    description: "Three interlocking angled roof shells clipped cleanly at a glazed plaza plinth plus sculptural lobby mesh.",
    plan: ConstructionPlan.parse({
      title: "Tri-Shell Contemporary Museum",
      references: [],
      levels: [{
        name: "Gallery Plaza",
        height: 4.8,
        slabThickness: 0.3,
        perimeter: [
          { at: [-14, -10], thickness: 0.3, glazed: true },
          { at: [14, -10], thickness: 0.3, glazed: true },
          { at: [14, 10], thickness: 0.3, glazed: true },
          { at: [-14, 10], thickness: 0.3, glazed: true },
        ],
      }],
      roof: { kind: "none", pitchDeg: 0 },
      materials: { floor: "#dad5cc", walls: "#8aa3b8", ceiling: "#f4f1ea", roof: "#ebe7de" },
      forms: [
        {
          id: "west-shell", label: "West Vault Shell", role: "shell", kind: "loft", level: 0, offset: 4.5, thickness: 0.3, smooth: true,
          profiles: [{ elevation: 0, outline: [[-18, -10], [-2, -10], [-2, 10], [-18, 10]] }, { elevation: 6.5, outline: [[-14, -4], [-5, -4], [-5, 4], [-14, 4]] }],
          clip: [{ normal: [1, 0, 0], offset: 1.5 }],
          finish: { material: "stone" },
        },
        {
          id: "east-shell", label: "East Vault Shell", role: "shell", kind: "loft", level: 0, offset: 4.5, thickness: 0.3, smooth: true,
          profiles: [{ elevation: 0, outline: [[2, -10], [18, -10], [18, 10], [2, 10]] }, { elevation: 7.5, outline: [[5, -4], [14, -4], [14, 4], [5, 4]] }],
          clip: [{ normal: [-1, 0, 0], offset: 1.5 }],
          finish: { material: "concrete" },
        },
        {
          id: "sculpture-fin", label: "Custom Lobby Fold", role: "custom", kind: "mesh", level: 0, offset: 0,
          vertices: [[0, -3, 0], [3, 0, 0], [0, 3, 0], [0, 0, 5.2]],
          indices: [0, 1, 3, 1, 2, 3, 2, 0, 3],
          doubleSided: true,
          sourceProgram: "tri-fold-hyperbolic-fin",
          finish: { material: "bronze" },
        },
      ],
      assumptions: [],
    }),
  },
  {
    id: "terraced-courtyard-palace",
    label: "Terraced Courtyard Cultural Palace",
    description: "Setback two-storey courtyard palace combining inner water court void, sandstone masonry, rooftop chhatris, and jaali screens.",
    plan: ConstructionPlan.parse({
      title: "Step-Terrace Courtyard Palace",
      references: [],
      design: {
        intent: "Two-storey stepped courtyard palace with corner chhatri kiosks and carved jaali screen bays.",
        confirmed: [],
        missing: [],
        styles: ["mughal", "rajput"],
        principles: ["courtyard-organisation", "symmetry", "hierarchy"],
        roofStrategy: "Terrace parapets crowned by symmetrically placed chhatri kiosks.",
        materialStrategy: "Warm sandstone base, carved stone jaali screens, marble domes.",
      },
      levels: [
        {
          name: "Audience Court", height: 4.5, slabThickness: 0.35,
          perimeter: [
            { at: [-14, -12], thickness: 0.4, openings: [{ kind: "door", offset: 12.2, width: 3.6, height: 3.4, sill: 0 }] },
            { at: [14, -12], thickness: 0.4 },
            { at: [14, 12], thickness: 0.4 },
            { at: [-14, 12], thickness: 0.4 },
          ],
          voids: [[[-6, -5], [6, -5], [6, 5], [-6, 5]]],
        },
        {
          name: "Upper Terrace Gallery", height: 3.8, slabThickness: 0.3,
          perimeter: [
            { at: [-12, -10], thickness: 0.35 },
            { at: [12, -10], thickness: 0.35 },
            { at: [12, 10], thickness: 0.35 },
            { at: [-12, 10], thickness: 0.35 },
          ],
          voids: [[[-6, -5], [6, -5], [6, 5], [-6, 5]]],
        },
      ],
      roof: { kind: "flat", pitchDeg: 0 },
      materials: { floor: "#d7c3a8", walls: "#c68964", ceiling: "#ece5da", roof: "#b87f5d" },
      concepts: [
        { concept: "chhatri", label: "Corner Chhatri", at: [10, 8], size: 2.8, level: 1, radial: 4, about: [0, 0] },
        { concept: "jaali", label: "Court Screen", at: [0, -10], length: 6, height: 2.8, level: 1 },
      ],
      assumptions: [],
    }),
  },
  {
    id: "spiral-library-rotunda",
    label: "Spiral Ramp Library Rotunda",
    description: "Circular glazed reading drum with ascending 3D helical reading ramp and radial dome skylight.",
    plan: ConstructionPlan.parse({
      title: "Rotunda Reading Spiral",
      references: [],
      levels: [{
        name: "Reading Room",
        height: 7.5,
        slabThickness: 0.35,
        perimeter: [
          { at: [14, 0], thickness: 0.3, glazed: true, curveOffset: 5.5 },
          { at: [0, 14], thickness: 0.3, glazed: true, curveOffset: 5.5 },
          { at: [-14, 0], thickness: 0.3, glazed: true, curveOffset: 5.5 },
          { at: [0, -14], thickness: 0.3, glazed: true, curveOffset: 5.5 },
        ],
      }],
      roof: { kind: "none", pitchDeg: 0 },
      materials: { floor: "#e2ddd4", walls: "#98afc2", ceiling: "#f4f1ea", roof: "#6c7680" },
      components: [
        { type: "dome", label: "Rotunda Skylight Dome", level: 0, offset: 7.5, at: [0, 0], radius: 13.5, height: 5.2, profile: "elliptical", ribs: 12, finish: { material: "glass" } },
      ],
      forms: [{
        id: "spiral-ramp",
        label: "Helical Gallery Ramp",
        role: "bridge",
        kind: "sweep",
        level: 0,
        offset: 0.4,
        curve: "spline",
        points: [[9, 0], [6.4, 6.4], [0, 9], [-6.4, 6.4], [-9, 0], [-6.4, -6.4], [0, -9]],
        elevations: [0, 1.0, 2.0, 3.0, 4.0, 5.0, 6.0],
        width: 2.8,
        height: 0.35,
        finish: { material: "timber" },
      }],
      assumptions: [],
    }),
  },
];
