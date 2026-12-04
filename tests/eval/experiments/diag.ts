import { z } from "zod";
import { ANALYZE_SYSTEM } from "@/lib/gemini/prompts";
import { Analysis } from "@/lib/vision/schemas";
import type { Experiment } from "../recognition-lab.test";

const INSTRUCTION = "Understand this school drawing. List every room, block, corridor, stair, pergola, column and opening as its own element with its outline. Give geometry only where sizes are stated. Do not invent dimensions.";

const Region = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
const Inventory = z.object({
  items: z.array(z.object({
    label: z.string(),
    kind: z.enum(["classroom", "toilet", "art_room", "staff_room", "stair", "corridor", "pergola", "column", "door", "window", "other"]),
    labelSource: z.enum(["written", "inferred"]),
    region: Region,
  })),
});

const BASE = { model: "", system: ANALYZE_SYSTEM, maxOutputTokens: 12000 };

const experiments: Experiment[] = [
  { ...BASE, name: "E0_baseline_1600", prompt: INSTRUCTION, schema: Analysis, imageMaxSide: 1600 },
  { ...BASE, name: "E1_baseline_media_high", prompt: INSTRUCTION, schema: Analysis, imageMaxSide: 1600, mediaResolution: "MEDIA_RESOLUTION_HIGH" },
  {
    name: "E2_inventory_only", model: "", maxOutputTokens: 8000, imageMaxSide: 1600, mediaResolution: "MEDIA_RESOLUTION_HIGH",
    system: "You are an architecture analyst. Read the floor plan sketch and list every architectural element separately. Output only JSON.",
    prompt: "List every visible room, classroom, toilet block, art room, staff room, stair, corridor, pergola and column as a separate item. Each repeated room gets its own item even when the label repeats. Give the written label exactly, or label it by function and set labelSource inferred. Give an approximate bounding region in normalised image coordinates (x, y, w, h between 0 and 1, origin top-left).",
    schema: Inventory,
  },
];
export default experiments;
