/** Self-contained, locally served visual assets with canonical procedural counterparts. */
export const STUDIO_ASSETS = {
  "lounge-chair": {
    type: "furniture",
    shape: "lounge-chair",
    detail: 4,
    url: "/studio-assets/lounge-chair.glb",
    source: "https://polyhaven.com/a/mid_century_lounge_chair",
    license: "CC0-1.0",
    author: "Kuutti Siitonen",
    triangles: 6148,
  },
  "kenney-tree": {
    type: "landscape", shape: "tree", detail: 3,
    url: "/studio-assets/kenney-tree.glb", source: "https://kenney.nl/assets/nature-kit",
    license: "CC0-1.0", author: "Kenney", triangles: 114,
  },
  "kenney-plant-bush": {
    type: "landscape", shape: "shrub", detail: 3,
    url: "/studio-assets/kenney-plant-bush.glb", source: "https://3d.verdagris.com/assets/plant-bush",
    license: "CC0-1.0", author: "Kenney", triangles: 32,
  },
} as const;
