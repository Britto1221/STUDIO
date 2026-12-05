// Development-time curation of Getty AAT terms for Studio's knowledge library. Not part of the app or its build.
// For each Studio concept it asks Getty's public SPARQL endpoint for the AAT concept whose preferred or English
// alternate label matches the search term, and writes the AAT id, preferred label, up to six English alternate
// labels and the broader preferred term to src/lib/architecture/data/aat.json. Run: node scripts/curate-aat.mjs
// Getty AAT is Open Data Commons Attribution (ODC-By) 1.0; the attribution lives in docs/LICENSES.md and in
// the data file's header.
import { writeFile } from "node:fs/promises";

// Studio concept id -> AAT search term (an AAT label, usually plural).
const TERMS = {
  podium: "podiums (building divisions)", plinth: "plinths", pedestal: "pedestals", cantilever: "cantilevers",
  setback: "setbacks", overhang: "overhangs", atrium: "atriums (interior spaces)", courtyard: "courtyards",
  pavilion: "pavilions (light buildings)", rotunda: "rotundas (buildings)", portico: "porticoes", loggia: "loggias",
  colonnade: "colonnades", arcade: "arcades", clerestory: "clerestories", "monumental-gateway": "gateways",
  ziggurat: "ziggurats", pylon: "pylons (gateways)", obelisk: "obelisks", "hypostyle-hall": "hypostyle halls", balcony: "balconies",
  chhatri: "chhatris", iwan: "iwans", pishtaq: "pishtaqs", muqarnas: "muqarnas", mashrabiya: "mashrabiyas", jaali: "jali",
  minaret: "minarets", mihrab: "mihrabs", finial: "finials", "dome-drum": "drums (wall components)",
  pendentive: "pendentives", squinch: "squinches", cornice: "cornices", chhajja: "chajjas", entablature: "entablatures",
  architrave: "architraves (entablature)", frieze: "friezes (entablature components)", pediment: "pediments",
  pilaster: "pilasters", buttress: "buttresses", "flying-buttress": "flying buttresses", pinnacle: "pinnacles (ornaments)", spire: "spires",
  tower: "towers (single built works)", tracery: "tracery", quoin: "quoins", balustrade: "balustrades", crenellation: "crenellations",
  "semicircular-arch": "round arches", "segmental-arch": "segmental arches", "pointed-arch": "pointed arches", "lancet-arch": "lancet arches",
  "horseshoe-arch": "horseshoe arches", "ogee-arch": "ogee arches", "tudor-arch": "Tudor arches", "trefoil-arch": "trefoil arches",
  "multifoil-arch": "multifoil arches", "elliptical-arch": "elliptical arches", "parabolic-arch": "parabolic arches", "flat-arch": "flat arches",
  "hemispherical-dome": "hemispherical domes", "onion-dome": "onion domes", "ribbed-dome": "ribbed domes", "geodesic-dome": "geodesic domes",
  "barrel-vault": "barrel vaults", "groin-vault": "groin vaults", "ribbed-vault": "rib vaults", "cloister-vault": "cloister vaults",
  "fan-vault": "fan vaults", doric: "Doric order", tuscan: "Tuscan order", ionic: "Ionic order", corinthian: "Corinthian order",
  composite: "Composite order", "column-shaft": "shafts (column components)", capital: "capitals (column components)",
  "column-base": "bases (supports)", fluting: "fluting", entasis: "entasis", "curtain-wall": "curtain walls (nonbearing walls)",
  mullion: "mullions", transom: "transoms (opening components)", "double-skin-facade": "double-skin facades", "brise-soleil": "brise-soleil",
  louvers: "louvers", diagrid: "diagrids", "space-frame": "space frames", "shell-structure": "shell structures",
  "tensile-membrane": "tensile structures", gridshell: "gridshells", "curved-wall": "curved walls", "exposed-concrete": "exposed concrete",
  "half-dome": "semidomes", dentil: "dentils (motifs)", archivolt: "archivolts",
};

const query = (term) => `select ?s ?l (group_concat(distinct ?alt; separator="|") as ?alts) ?b where {
  ?s a gvp:Concept; skos:inScheme aat: ; gvp:prefLabelGVP/xl:literalForm ?l ; luc:term "${term.replace(/\s*\([^)]*\)\s*$/, "").replace(/"/g, "")}" .
  optional { ?s xl:altLabel/xl:literalForm ?alt . filter(lang(?alt)="en") }
  optional { ?s gvp:broaderPreferred/gvp:prefLabelGVP/xl:literalForm ?b } } group by ?s ?l ?b limit 200`;

const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
const out = {};
for (const [id, term] of Object.entries(TERMS)) {
  const url = `https://vocab.getty.edu/sparql.json?query=${encodeURIComponent(query(term))}`;
  const response = await fetch(url, { headers: { "user-agent": "studio-dev-curation" } });
  if (!response.ok) { console.error(id, response.status); continue; }
  const rows = (await response.json()).results.bindings.filter((b) => b.s && b.l).map((b) => ({
    aat: b.s.value.split("/").pop(), label: b.l.value, alts: b.alts?.value ? b.alts.value.split("|") : [], broader: b.b?.value,
  }));
  // Exact preferred label first, then an exact alternate label, then (for an unqualified term) the label without its qualifier; otherwise the concept is left out, never guessed.
  const want = norm(term);
  const bare = (s) => norm(s.replace(/\s*\([^)]*\)\s*$/, ""));
  const hit = rows.find((r) => norm(r.label) === want) ?? rows.find((r) => r.alts.some((a) => norm(a) === want))
    ?? (term.includes("(") ? undefined : rows.find((r) => bare(r.label) === bare(term)));
  if (!hit) { console.error(`no exact match: ${id} (${term}) among ${rows.slice(0, 4).map((r) => r.label).join("; ")}`); continue; }
  out[id] = { aat: hit.aat, label: hit.label, alt: hit.alts.filter((a) => norm(a) !== norm(hit.label)).slice(0, 6), ...(hit.broader ? { broader: hit.broader } : {}) };
  console.log(id, hit.aat, hit.label);
}
const file = {
  source: "Getty Art & Architecture Thesaurus (AAT), https://www.getty.edu/research/tools/vocabularies/aat/",
  licence: "Open Data Commons Attribution License (ODC-By) 1.0",
  attribution: "Contains information from the Art & Architecture Thesaurus (AAT)®, which is made available under the ODC Attribution License.",
  retrieved: new Date().toISOString().slice(0, 10),
  concepts: out,
};
await writeFile(new URL("../src/lib/architecture/data/aat.json", import.meta.url), `${JSON.stringify(file, null, 1)}\n`);
console.log(Object.keys(out).length, "of", Object.keys(TERMS).length, "concepts matched");
