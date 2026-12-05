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
} as const;

export type MaterialName = keyof typeof MATERIAL_COLOURS;
export const MATERIAL_NAMES = Object.keys(MATERIAL_COLOURS) as MaterialName[];

export function materialColour(name: MaterialName): string {
  return MATERIAL_COLOURS[name];
}
