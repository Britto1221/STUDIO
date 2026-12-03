/**
 * Calculator catalogue: the single list used by the Measure directory, the command
 * palette, favourites and history. Slugs are stable (stored in calculator_entries).
 */
export type CalculatorGroup = "Scale" | "Units" | "Area & volume" | "Circulation" | "Site planning" | "Sheets & print" | "Materials";

export type CalculatorMeta = {
  slug: string;
  name: string;
  group: CalculatorGroup;
  description: string;
  keywords: string[];
};

export const CALCULATORS: CalculatorMeta[] = [
  { slug: "scale-convert", name: "Real ↔ drawing size", group: "Scale", description: "Convert a real measurement to its size on a drawing at a given scale, or back.", keywords: ["scale", "drawing", "1:100", "real"] },
  { slug: "scale-change", name: "Change drawing scale", group: "Scale", description: "Resize a measurement or whole drawing from one scale to another.", keywords: ["rescale", "resize", "factor"] },
  { slug: "scale-identify", name: "Identify a scale", group: "Scale", description: "Work out the scale of a drawing from one known dimension.", keywords: ["find scale", "unknown scale"] },
  { slug: "cad-units", name: "CAD unit conversion", group: "Scale", description: "AutoCAD drawing units between millimetres and metres, with scale factors.", keywords: ["autocad", "mm", "metre", "units", "scale factor"] },
  { slug: "length", name: "Length", group: "Units", description: "mm, cm, m, km, inches, feet, feet-and-inches and yards.", keywords: ["feet", "inches", "metres", "convert"] },
  { slug: "area-units", name: "Area units", group: "Units", description: "Square metres, square feet, acres and hectares.", keywords: ["sq ft", "sqm", "acre", "hectare"] },
  { slug: "volume-units", name: "Volume units", group: "Units", description: "Cubic metres and cubic feet.", keywords: ["cubic", "cum", "cft"] },
  { slug: "shape-area", name: "Shape area", group: "Area & volume", description: "Rectangle, triangle, circle, trapezium and any polygon by coordinates.", keywords: ["rectangle", "triangle", "circle", "trapezium", "polygon"] },
  { slug: "room-area", name: "Room, wall & floor area", group: "Area & volume", description: "Floor, wall and paintable areas of a room with openings deducted.", keywords: ["room", "wall", "floor", "openings"] },
  { slug: "built-up-area", name: "Built-up & carpet area", group: "Area & volume", description: "Carpet, built-up and super built-up area using the definitions you choose.", keywords: ["carpet", "built up", "super built up", "BUA"] },
  { slug: "volume", name: "Volume & excavation", group: "Area & volume", description: "Prism volumes, excavation with bulking, and concrete with wastage.", keywords: ["excavation", "concrete", "volume", "bulking"] },
  { slug: "staircase", name: "Staircase", group: "Circulation", description: "Risers, treads, run, pitch and flight arrangement, with a diagram.", keywords: ["stairs", "riser", "tread", "dog-legged", "u-shaped"] },
  { slug: "ramp", name: "Ramp", group: "Circulation", description: "Run, sloping length and gradient, with a section diagram.", keywords: ["ramp", "slope", "gradient", "accessibility"] },
  { slug: "site-coverage", name: "Coverage, FAR / FSI", group: "Site planning", description: "Ground coverage, FAR/FSI, open space and site utilisation against your limits.", keywords: ["far", "fsi", "ground coverage", "setback"] },
  { slug: "parking", name: "Parking estimate", group: "Site planning", description: "Parking area from car spaces and an allowance per space.", keywords: ["parking", "ecs", "car"] },
  { slug: "occupancy", name: "Occupancy & area programme", group: "Site planning", description: "Occupant load from area per person, and an area statement with percentages.", keywords: ["occupancy", "area statement", "programme", "distribution"] },
  { slug: "sheet-size", name: "Sheet sizes & fitting", group: "Sheets & print", description: "ISO A0–A5 sizes, printable area, and the largest scale that fits a drawing.", keywords: ["a1", "a0", "sheet", "margin", "fit"] },
  { slug: "print-resolution", name: "Print & DPI", group: "Sheets & print", description: "Pixels needed for a print size at a DPI, and print resizing percentages.", keywords: ["dpi", "pixels", "print", "resize"] },
  { slug: "masonry", name: "Brick & block work", group: "Materials", description: "Units and mortar for a wall, with waste allowance.", keywords: ["brick", "block", "mortar", "masonry"] },
  { slug: "finishes", name: "Tiles, flooring, plaster & paint", group: "Materials", description: "Tile counts, flooring, plaster mortar and paint litres.", keywords: ["tiles", "flooring", "plaster", "paint"] },
  { slug: "concrete-mix", name: "Concrete materials", group: "Materials", description: "Cement, sand and aggregate for a nominal mix and volume.", keywords: ["cement", "sand", "aggregate", "m20", "mix"] },
];

export const calculatorBySlug = (slug: string) => CALCULATORS.find((c) => c.slug === slug);
