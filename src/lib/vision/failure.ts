import type { DesignSpec, VerificationReport } from "./schemas";
import type { RenderMethod } from "./render-method";

/**
 * Explains why an externally generated render went wrong, deterministically, from the
 * comparison report, the specification and the prompt that was used. The aim is to stop
 * the rewrite-and-retry loop when rewriting cannot help.
 */
export const FAILURE_CAUSES = {
  missing_information: { label: "Missing information", hint: "Nothing confirmed describes this yet. Confirm it once and it will be included from now on." },
  prompt_ambiguity: { label: "Prompt did not state it", hint: "The specification covers this but the prompt you used did not say it clearly." },
  architectural_inconsistency: { label: "Conflicting requirements", hint: "The confirmed requirements disagree about this. Resolve the conflict before generating again." },
  model_limitation: { label: "Image model limitation", hint: "The prompt stated this clearly and the model still changed it." },
} as const;
export type FailureCause = keyof typeof FAILURE_CAUSES;

type Finding = VerificationReport["findings"][number];
export type Diagnosis = { id: string; cause: FailureCause; attempts: number };
export type Recommendation = { method: RenderMethod; message: string };

const TOPICS: Record<Finding["category"], RegExp> = {
  shape: /footprint|massing|form|shape|outline|silhouette/i,
  floor_count: /\bfloors?\b|storey|story|stories|level/i,
  roof: /roof|eave|ridge|parapet|canopy/i,
  walls: /\bwalls?\b/i,
  windows: /window|glazing|fenestration/i,
  doors: /\bdoors?\b|entr(?:y|ance)/i,
  proportions: /proportion|dimension|height|width|length|depth|\d\s?(?:m|mm|cm|ft)\b/i,
  materials: /material|finish|cladding|brick|timber|wood|concrete|stone|steel|glass|plaster/i,
  colours: /colou?r|palette|#[0-9a-f]{6}/i,
  furniture: /furniture|chair|table|bed|desk|sofa|bench/i,
  camera: /camera|viewpoint|perspective|angle|eye[- ]level|orthographic|elevation/i,
  unrequested: /do not add|no additional|only (?:the )?requested|unrequested/i,
  missing: /(?!)/,
  other: /(?!)/,
};

const GEOMETRIC = new Set<Finding["category"]>(["shape", "floor_count", "roof", "walls", "windows", "doors", "proportions"]);

function words(text: string) {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
}

function mentions(text: string, finding: Finding) {
  if (TOPICS[finding.category].test(text)) return true;
  const lower = text.toLowerCase();
  return words(finding.element).some((w) => lower.includes(w));
}

function specText(spec: DesignSpec) {
  return [
    ...spec.facts.filter((f) => f.provenance === "confirmed" || f.provenance === "extracted").map((f) => `${f.label} ${f.value} ${f.unit ?? ""}`),
    ...spec.preserve.map((p) => p.text),
    ...spec.modify.map((m) => m.text),
    ...spec.prohibited,
  ].join("\n");
}

export function diagnoseReport(report: Pick<VerificationReport, "findings">, { spec, prompt, history = [] }: {
  spec: DesignSpec;
  /** The prompt text the user actually used for this render. */
  prompt: string;
  /** Earlier reports for the same session, newest first, excluding this one. */
  history?: Pick<VerificationReport, "findings">[];
}): { diagnoses: Diagnosis[]; preserved: string[]; recommendation: Recommendation | null } {
  const covered = specText(spec);
  const diagnoses: Diagnosis[] = [];

  for (const finding of report.findings) {
    if (finding.status === "consistent") continue;
    const attempts = 1 + history.filter((r) => r.findings.some((f) => f.category === finding.category && f.status === "deviation")).length;
    let cause: FailureCause;
    if (finding.status === "cannot_verify") cause = "missing_information";
    else if (spec.conflicts.some((c) => mentions(c.description, finding))) cause = "architectural_inconsistency";
    else if (!mentions(covered, finding) && finding.category !== "unrequested") cause = "missing_information";
    else if (!mentions(prompt, finding)) cause = "prompt_ambiguity";
    else cause = "model_limitation";
    diagnoses.push({ id: finding.id, cause, attempts });
  }

  const preserved = report.findings.filter((f) => f.status === "consistent" && f.element.trim()).map((f) => f.element.trim());
  const stuck = diagnoses.filter((d) => d.cause === "model_limitation" && d.attempts >= 2);
  let recommendation: Recommendation | null = null;
  if (stuck.length) {
    const categories = stuck.map((d) => report.findings.find((f) => f.id === d.id)!.category);
    const geometric = categories.some((c) => GEOMETRIC.has(c) || c === "camera");
    const attempts = Math.max(...stuck.map((d) => d.attempts));
    recommendation = geometric
      ? {
          method: "geometry_reference",
          message: `The image model has changed the same geometry in ${attempts} results although the prompt states it. Another rewrite is unlikely to fix it. Produce the view from the 3D reference or the coloured drawing, then use the image model only for materials and light.`,
        }
      : {
          method: "generative_prompt",
          message: `The same issue has appeared in ${attempts} results. Apply the targeted correction as an edit to the best result so far, rather than generating a new image from the full prompt.`,
        };
  }
  return { diagnoses, preserved, recommendation };
}
