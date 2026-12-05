import "server-only";
import sharp from "sharp";
import type { Analysis } from "@/lib/vision/schemas";
import { JointReading, jointInventory } from "@/lib/vision/joint";
import type { ModelCall, PassCall } from "./recognition";

// The joint pass: every reference in one request, each downscaled so the request stays small, with the
// elements already read from each. The model states relations; ../vision/joint checks every one of them.

const SYSTEM = "You read several architectural references of one building together for an architecture student: plans, elevations, sections, perspective sketches and details. Report only relations the drawings show, never invent elements or measurements, and output JSON only.";
const SIDE = 1024;

const PROMPT = [
  "These references show one building. For each reference give its view (plan, elevation, section, perspective, axonometric, detail, photo or unknown), the floor it shows when it is a plan, the façade it shows when it is an elevation, and its role: primary, supplementary, duplicate (another photograph of the same drawing) or detail.",
  "Then list correspondences between the elements below, using only their ids:",
  "same_element when two references show the same room, stair, block or pergola (never two different rooms that share a name);",
  "above or below when an element on one floor plan sits over or under an element on another floor plan;",
  "shown_in_elevation when an elevation shows a plan element; cut_by_section when a section cuts it.",
  "For two floor plans that can be overlaid, optionally report planRegistrations from one image index to the base plan's image index. Give three to six equivalent, non-collinear anchor positions using [x,y] fractions of the full image from the top left. Use building corners, column-grid intersections or stair cores that occupy the same plan position. Omit a registration when these relationships are unclear. An elevation or perspective is never a plan registration.",
  "List the floors named across all references, lowest first. Leave a list empty when the drawings do not show it.",
].join(" ");

/** Downscales one reference for the joint pass. Orientation is applied once, as in the recognition passes. */
async function small(data: string): Promise<Buffer> {
  return sharp(Buffer.from(data, "base64")).rotate().resize({ width: SIDE, height: SIDE, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
}

export async function jointCall(analysis: Analysis, images: { data: string }[]): Promise<PassCall> {
  return {
    system: SYSTEM,
    prompt: `${PROMPT}\n\nElements read so far:\n${jointInventory(analysis)}`,
    schema: JointReading,
    images: await Promise.all(images.map(async (image, index) => ({ label: `Reference ${index + 1}`, bytes: await small(image.data) }))),
  };
}

/** Runs the joint pass. Returns null when the answer does not validate; the caller keeps the separate readings. */
export async function readJointly(analysis: Analysis, images: { data: string }[], call: ModelCall): Promise<JointReading | null> {
  const raw = await call(await jointCall(analysis, images));
  const parsed = JointReading.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
