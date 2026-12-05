/** How a building's parts are organised in plan and massing. Shared by the knowledge library and construction plans. */
export const COMPOSITIONS = ["axial-symmetric", "bilateral", "radial", "linear", "clustered", "courtyard", "stacked", "freeform", "asymmetric"] as const;
export type Composition = (typeof COMPOSITIONS)[number];
