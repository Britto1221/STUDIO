import type { Question, SpecFact } from "./schemas";

// Matches an analysis question to a confirmed project specification by key or label, with known aliases.
// Clarification itself is the planner's job (plan.ts, clarify.ts); this only reads project memory.

const specAliases: Record<string, string[]> = {
  building_floor_count: ["number_of_floors", "floor_count"],
  floor_floor_to_ceiling_height: ["floor_to_ceiling_height", "ceiling_height"],
  materials_palette: ["material_palette"],
  colours_palette: ["colour_palette", "color_palette", "colors_palette"],
  style_architectural: ["architectural_style"],
  walls_thickness: ["wall_thickness"],
};
const specKey = (key: string) => key.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

export function projectAnswerFact(question: Pick<Question, "specKey">, facts: SpecFact[]) {
  if (!question.specKey) return;
  const key = specKey(question.specKey);
  const confirmed = facts.filter((fact) => fact.provenance === "confirmed");
  return confirmed.find((fact) => fact.key === question.specKey) ?? confirmed.find((fact) => {
    const aliases = [key, ...(specAliases[key] ?? [])];
    return aliases.includes(specKey(fact.key)) || aliases.includes(specKey(fact.label));
  });
}
