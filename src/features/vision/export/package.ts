import JSZip from "jszip";
import type { Analysis, Answers, CompiledPrompt, DesignSpec } from "@/lib/vision/schemas";

export type PackageInput = {
  title: string;
  files: { name: string; blob: Blob }[];
  prompt: CompiledPrompt;
  spec: DesignSpec | null;
  answers: Answers;
  analysis: Analysis | null;
};

export async function buildRenderingPackage(input: PackageInput): Promise<Blob> {
  const archive = new JSZip();
  archive.file("enhanced-prompt.txt", input.prompt.detailed);
  archive.file("concise-prompt.txt", input.prompt.concise);
  archive.file("architectural-constraints.txt", input.prompt.constraints);
  archive.file("assumptions.txt", input.prompt.assumptions);
  if (input.prompt.negative) archive.file("negative-constraints.txt", input.prompt.negative);
  archive.file("design-specifications.json", JSON.stringify({
    title: input.title,
    specification: input.spec,
    answers: input.answers,
    analysis: input.analysis,
  }, null, 2));
  const used = new Set<string>();
  for (const { name, blob } of input.files) {
    const safe = name.split(/[\\/]/).pop()?.replace(/[^a-z0-9._-]+/gi, "-").replace(/^\.+/, "").slice(0, 130) || "reference";
    const extension = safe.lastIndexOf(".");
    const stem = extension > 0 ? safe.slice(0, extension) : safe;
    const suffix = extension > 0 ? safe.slice(extension) : "";
    let candidate = safe;
    for (let count = 2; used.has(candidate.toLowerCase()); count++) candidate = `${stem}-${count}${suffix}`;
    used.add(candidate.toLowerCase());
    archive.file(`references/${candidate}`, await blob.arrayBuffer());
  }
  return archive.generateAsync({ type: "blob", mimeType: "application/zip" });
}
