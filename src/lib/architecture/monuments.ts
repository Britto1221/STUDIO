import catalogue from "./data/monuments-of-india.json";
import { findConcepts, normalise } from "./knowledge";

// Imported metadata and named parts are upstream observations, not independently verified measurements.
export const MONUMENT_SOURCE_REVISION = "367d134e375ae20100b2e9b9c0726a014dfe02b4";
export const MONUMENT_SOURCE = `https://github.com/amananandrai/monuments-of-india/blob/${MONUMENT_SOURCE_REVISION}`;
export const MONUMENT_ATTRIBUTION = "Monuments of India, Aman Anand Rai, MIT licence";

const phrase = (text: string) => ` ${normalise(text).join(" ")} `;
export type MonumentReference = (typeof catalogue)[number] & {
  components: { part: string; conceptId: string; term: string }[];
  source: string;
  metadataSource: string;
};

/** Match named landmarks only; broad words such as 'temple' must not return arbitrary monuments. */
export function retrieveMonuments(query: string, limit = 3): MonumentReference[] {
  const text = phrase(query);
  return catalogue.filter((item) => [item.name, item.id.replaceAll("-", " ")]
    .some((name) => normalise(name).length > 0 && text.includes(phrase(name))))
    .slice(0, Math.max(0, Math.min(limit, 6)))
    .map((item) => {
      const seen = new Set<string>();
      const components = item.parts.flatMap((part) => findConcepts(`${part.kind} ${part.name}`).flatMap(({ concept }) => {
        if (seen.has(concept.id) || !concept.geometry) return [];
        seen.add(concept.id);
        return [{ part: part.name, conceptId: concept.id, term: concept.term }];
      }));
      return { ...item, components, source: `${MONUMENT_SOURCE}/js/monuments/${item.id}.js`, metadataSource: `${MONUMENT_SOURCE}/js/data.js` };
    });
}

export function describeMonuments(items: MonumentReference[], maxChars = 1400): string {
  const lines: string[] = [];
  for (const item of items) {
    const line = `MONUMENT REFERENCE ${item.name} (${item.place}; ${item.built}; ${item.style}; ${item.material}). `
      + `Source: ${MONUMENT_ATTRIBUTION}, ${item.metadataSource}; anatomy: ${item.source}. Upstream observations, not independently verified. `
      + (item.components.length ? `Related Studio geometry concepts: ${item.components.map(({ conceptId }) => conceptId).join(", ")}.` : "");
    if ([...lines, line].join("\n").length > maxChars) break;
    lines.push(line);
  }
  return lines.join("\n");
}
