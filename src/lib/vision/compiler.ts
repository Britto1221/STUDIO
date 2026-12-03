import type { Annotation, CompiledPrompt, DesignSpec, PromptTarget, Region, SpecFact, VerificationReport } from "./schemas";
import { allowCinematicDirection, deliveryDirections, intendedDeliverables, type Deliverable } from "./deliverables";

const tidy = (text: string) => text.trim().replace(/\s+/g, " ").replace(/--(?=[a-z])/gi, "—");
const finish = (text: string) => /[.!?]$/.test(text) ? text : `${text}.`;
const unique = (lines: string[]) => [...new Set(lines.map(tidy).filter(Boolean))];
const factText = (fact: SpecFact) => [tidy(fact.value), tidy(fact.unit ?? "")].filter(Boolean).join(" ");

const taste = {
  faithful: "Use a restrained, reference-faithful architectural rendering with legible forms.",
  editorial: "Use considered architectural photography, with subtle contrast and natural material detail.",
  conceptual: "Use a focused architectural concept illustration that keeps the design intent legible.",
};

function imperative(prefix: "Keep" | "Change" | "Do not", raw: string) {
  const clean = tidy(raw);
  if (prefix === "Do not") {
    const exclusion = /^(?:exclude|no)\s+(.+)$/i.exec(clean);
    if (exclusion) return finish(`Do not include ${exclusion[1]}`);
    if (/^avoid\s+/i.test(clean)) return finish(clean);
  }
  if (prefix === "Change" && /^(?:move|relocate|replace|remove|adjust|add|render|extend|recolour|recolor)\s/i.test(clean)) {
    return finish(clean[0].toUpperCase() + clean.slice(1));
  }
  const text = clean.replace(new RegExp(`^${prefix}\\s+`, "i"), "");
  if (prefix === "Keep" && /^preserve\s+/i.test(text)) return finish(`Keep ${text.slice(9)}`);
  return text ? finish(`${prefix} ${text}`) : "";
}

function constraints(spec: DesignSpec) {
  return unique([
    ...spec.facts.filter((fact) => fact.provenance === "confirmed" && fact.value.trim())
      .map((fact) => finish(`Keep the confirmed requirement for ${tidy(fact.label || fact.key)} at ${factText(fact)}`)),
    ...spec.preserve.map(({ text }) => imperative("Keep", text)),
    ...spec.prohibited.map((text) => imperative("Do not", text)),
    ...spec.modify.map(({ text }) => imperative("Change", text)),
  ]);
}

export function checkPromptConstraints(spec: DesignSpec, text: string): string[] {
  const lines = new Set(text.split(/\r?\n/).map((line) => line.trim().replace(/^(?:[-*]|\d+\.)\s+/, "")
    .replace(/\s+/g, " ").toLowerCase()));
  const deliverables = spec.deliverables ?? intendedDeliverables(spec.sourceInstruction ?? spec.objective);
  return [...constraints(spec), ...deliveryDirections(deliverables)].filter((line) => !lines.has(line.toLowerCase()));
}

function sceneLines(spec: DesignSpec, photographic: boolean) {
  const scene = spec.scene;
  const confirmed = spec.facts.filter((fact) => fact.provenance === "confirmed" && fact.value.trim());
  const locked = (key: RegExp) => confirmed.some((fact) => key.test(`${fact.category} ${fact.key}`));
  return unique([
    photographic && scene.view && !locked(/\b(?:camera|view)\b/i) ? finish(`Use this view — ${tidy(scene.view)}`) : "",
    photographic && scene.camera && !locked(/\bcamera\b/i) ? finish(`Camera — ${tidy(scene.camera)}`) : "",
    scene.materials.length && !locked(/\bmaterials?\b/i) ? finish(`Materials — ${unique(scene.materials).join(", ")}`) : "",
    scene.palette.length && !locked(/\bcolou?rs?\b/i) ? finish(`Colour palette — ${scene.palette.join(", ")}`) : "",
    photographic && scene.lighting && !locked(/\blighting\b/i) ? finish(`Lighting — ${tidy(scene.lighting)}`) : "",
    photographic && scene.style && !locked(/\bstyle\b/i) ? finish(`Rendering style — ${tidy(scene.style)}`) : "",
    photographic && scene.environment ? finish(`Setting — ${tidy(scene.environment)}`) : "",
    photographic && scene.composition ? finish(`Composition — ${tidy(scene.composition)}`) : "",
    photographic && scene.people ? finish(`People — ${tidy(scene.people)}`) : "",
    photographic && spec.tasteProfile && !locked(/\bstyle\b/i) ? taste[spec.tasteProfile] : "",
  ]);
}

export function compilePrompt(spec: DesignSpec, target: PromptTarget): CompiledPrompt {
  const mandatory = constraints(spec);
  const deliverables = spec.deliverables ?? intendedDeliverables(spec.sourceInstruction ?? spec.objective);
  const directions = deliveryDirections(deliverables);
  const scene = sceneLines(spec, allowCinematicDirection(deliverables));
  const original = tidy(spec.sourceInstruction ?? spec.objective);
  const objective = original ? finish(original) : "Create an architectural image based on the supplied references.";
  const reference = "When references are supplied, use the original image as the primary guide. Use supporting references to check existing geometry and indicated areas.";
  const priority = "If any instructions conflict, follow the confirmed requirements and protected geometry first.";
  const format = target === "midjourney" ? "" : `Use a ${spec.scene.aspectRatio} image aspect ratio.`;
  const exclusions = unique(spec.prohibited).flatMap((line) => {
    const noun = /^(?:exclude|no)\s+([a-z][a-z-]*)[.!]?$/i.exec(line)?.[1];
    return noun ? [noun] : [];
  });
  const negativeSubjects = unique(spec.prohibited.flatMap((line) => {
    const subject = /^(?:do not\s+)?(?:include|add|introduce|show|insert|place|exclude|no)\s+(.+)$/i.exec(tidy(line))?.[1];
    return subject ? [subject.replace(/[.!?]$/, "")] : [];
  }));
  const flags = target === "midjourney"
    ? [`--ar ${spec.scene.aspectRatio}`, exclusions.length ? `--no ${exclusions.join(", ")}` : ""].filter(Boolean).join(" ")
    : "";
  const assumptions = spec.assumptions
    .filter(({ text }) => text.trim())
    .map(({ text, reason }) => reason ? finish(`${tidy(text)} (${tidy(reason)})`) : finish(tidy(text)))
    .join("\n");
  const drawingFacts = spec.facts.filter((fact) => fact.provenance === "extracted" && fact.value.trim())
    .map((fact) => finish(`The reference indicates ${tidy(fact.label || fact.key)} is ${factText(fact)}`));
  const unknown = unique(spec.facts.filter((fact) => fact.provenance === "unknown").map((fact) => fact.label));
  const unspecified = unknown.length ? finish(`Leave these values unspecified — ${unknown.join(", ")}`) : "";
  const vivid = scene.slice(0, 5).join(" ");
  const concise = [objective, reference, mandatory.length ? priority : "", ...mandatory, ...directions, unspecified, vivid, format, flags]
    .filter(Boolean).join("\n");
  const detailed = [
    objective, spec.typology ? finish(`Building type — ${tidy(spec.typology)}`) : "", reference,
    ...(spec.structuralReferences ?? []).map((item) => finish(tidy(item))),
    mandatory.length ? priority : "", ...mandatory, ...directions, ...drawingFacts, unspecified, ...scene, format, flags,
  ].filter(Boolean).join("\n");
  return {
    target,
    concise,
    detailed,
    constraints: mandatory.join("\n"),
    negative: target === "sd-flux" && negativeSubjects.length ? negativeSubjects.join(", ") : null,
    assumptions,
    missing: [...new Set([...checkPromptConstraints(spec, concise), ...checkPromptConstraints(spec, detailed)])],
  };
}

export function manualDesignSpec(instruction: string, annotations: Annotation[] = [], facts: SpecFact[] = [], deliverables: Deliverable[] = intendedDeliverables(instruction)): DesignSpec {
  const labelled = annotations.filter((annotation) => annotation.label.trim());
  const describe = (annotation: Annotation) => ({
    text: [annotation.label, annotation.note].filter(Boolean).join(" — ").slice(0, 300),
    elementId: annotation.elementId ?? annotation.id,
  });
  return {
    objective: instruction.trim().slice(0, 600),
    sourceInstruction: instruction.trim().slice(0, 4000),
    deliverables,
    typology: "",
    facts: [...facts, ...confirmedAnnotationFacts(labelled)].slice(0, 80),
    preserve: labelled.filter((annotation) => annotation.intent === "preserve").map(describe).slice(0, 40),
    modify: labelled.filter((annotation) => annotation.intent === "modify").map(describe).slice(0, 40),
    prohibited: [],
    assumptions: [],
    conflicts: [],
    scene: {
      view: "", camera: "", lighting: "", style: "", environment: "", composition: "",
      aspectRatio: "4:3", materials: [], palette: [], people: "",
    },
    geometry: null,
    geometryNote: "",
  };
}

export function confirmedAnnotationFacts(annotations: Annotation[]): SpecFact[] {
  return annotations.flatMap((annotation): SpecFact[] => {
    const measurement = annotation.dimension;
    if (!annotation.label.trim() || annotation.intent === "unspecified" || measurement?.source !== "user") return [];
    const id = (annotation.elementId ?? annotation.id).toLowerCase().replace(/[^a-z0-9_.-]+/g, "-");
    return [{
      key: `annotation.${id}`, label: annotation.label || "Annotated dimension", category: "dimensions",
      value: String(measurement.value), unit: measurement.unit, provenance: "confirmed", source: "User annotation",
    }];
  });
}

export function compileCorrection(report: Omit<VerificationReport, "correctionPrompt">, issue?: string, region?: Region) {
  const corrections = report.findings.filter((finding) => finding.status === "deviation" && finding.correction.trim())
    .filter((finding) => !region || !finding.region || overlaps(region, finding.region))
    .sort((a, b) => severity[b.severity] - severity[a.severity])
    .slice(0, 6);
  if (!corrections.length) return "";
  const matching = [...new Set(report.findings.filter((f) => f.status === "consistent" && f.element.trim()).map((f) => tidy(f.element)))].slice(0, 8);
  return [
    "Edit the generated render using the original reference and the confirmed project requirements.",
    issue?.trim() ? finish(`Address the reported issue — ${tidy(issue)}`) : "",
    ...corrections.map((finding) => finish(tidy(finding.correction))),
    matching.length ? finish(`These elements already match and must not change: ${matching.join(", ")}`) : "",
    "Keep all unrelated geometry, openings, materials, lighting, camera framing, and composition as they appear in the current render.",
  ].filter(Boolean).join("\n");
}

function overlaps(a: Region, b: Region) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

const severity = { high: 3, medium: 2, low: 1 };
