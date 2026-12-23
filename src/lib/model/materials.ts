// The material names the canonical model accepts, with the colour the 3D studio and the Pascal preview draw.
// Every edit that sets a material resolves it here, so a name is never free text in the model.

export const MATERIAL_COLOURS = {
  brick: "#b5654a",
  stone: "#c9c2b5",
  timber: "#b08a5a",
  render: "#efeae2",
  plaster: "#f4f1ea",
  concrete: "#9a9a9a",
  glass: "#cfe3ea",
  "curtain-wall": "#8199a7",
  "frosted-glass": "#d8e3e1",
  water: "#6fa1ad",
  marble: "#e2ddd2",
  sandstone: "#d2a979",
  terracotta: "#b8643f",
  metal: "#8d8a84",
  limestone: "#ddd4c0",
  granite: "#8e8984",
  tile: "#3f7f9a",
  copper: "#6fa38f",
  bronze: "#7a5a36",
  lead: "#8b9096",
  steel: "#78838a",
  aluminium: "#9ca5a6",
  corten: "#a05235",
  "perforated-metal": "#67716f",
  "ceramic-tile": "#b9b0a0",
  "clay-roof-tile": "#a35d47",
  "tensile-fabric": "#e2ded0",
  gfrc: "#d5d3c8",
  "exposed-concrete": "#a5a299",
  "polished-concrete": "#aaa59b",
  plywood: "#c39b67",
  soil: "#795b42",
  "lime-finish": "#eee4cd",
  "rammed-earth": "#b48359",
  grass: "#68754e",
} as const;

export type MaterialName = keyof typeof MATERIAL_COLOURS;
export const MATERIAL_NAMES = Object.keys(MATERIAL_COLOURS) as MaterialName[];

export function materialColour(name: MaterialName): string {
  return MATERIAL_COLOURS[name];
}
