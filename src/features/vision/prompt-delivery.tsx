"use client";

import { useState } from "react";
import { ArrowUpRight, Clipboard, Download, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice, Panel, PanelHeader } from "@/components/ui/misc";
import { checkPromptConstraints } from "@/lib/vision/compiler";
import type { Analysis, Answers, CompiledPrompt, DesignSpec, PromptTarget } from "@/lib/vision/schemas";
import type { PreparedAsset } from "./prepare/prepare-panel";
import { saveVisionVersion } from "./actions";
import { downloadFile, loadVisionImage, visionRequest } from "./browser";
import { visionTargets, type VisionAsset, type VisionVersion } from "./session";

export function PromptDelivery({ id, spec, prompt, assets, prepared, geometryCapture, analysis, answers, initialVersions, onTarget, onVerify, aiAvailable }: {
  id: string;
  spec: DesignSpec;
  prompt: CompiledPrompt;
  assets: VisionAsset[];
  prepared: PreparedAsset[];
  geometryCapture?: Blob;
  analysis: Analysis | null;
  answers: Answers;
  initialVersions: VisionVersion[];
  onTarget(target: PromptTarget): void;
  onVerify(prompt: string): void;
  aiAvailable: boolean;
}) {
  const [versions, setVersions] = useState(initialVersions);
  return <EditablePrompt key={`${prompt.target}:${prompt.detailed}`} {...{
    id, spec, prompt, assets, prepared, geometryCapture, analysis, answers, versions, setVersions, onTarget, onVerify, aiAvailable,
  }} />;
}

function EditablePrompt({ id, spec, prompt, assets, prepared, geometryCapture, analysis, answers, versions, setVersions, onTarget, onVerify, aiAvailable }: {
  id: string;
  spec: DesignSpec;
  prompt: CompiledPrompt;
  assets: VisionAsset[];
  prepared: PreparedAsset[];
  geometryCapture?: Blob;
  analysis: Analysis | null;
  answers: Answers;
  versions: VisionVersion[];
  setVersions: React.Dispatch<React.SetStateAction<VisionVersion[]>>;
  onTarget(target: PromptTarget): void;
  onVerify(prompt: string): void;
  aiAvailable: boolean;
}) {
  const [selected, setSelected] = useState<"concise" | "detailed">("detailed");
  const [text, setText] = useState({ concise: prompt.concise, detailed: prompt.detailed });
  const [label, setLabel] = useState("");
  const [compare, setCompare] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const current = text[selected];
  const missing = checkPromptConstraints(spec, current);
  const prior = versions.find((version) => version.id === compare);
  const structural = prepared.find((asset) => asset.role === "line_art") ??
    prepared.find((asset) => asset.role === "straight_lines") ??
    prepared.find((asset) => asset.role === "cleaned") ??
    prepared.find((asset) => asset.role === "edge_map") ??
    prepared.find((asset) => asset.role === "depth_map");
  const primary = assets[0];
  const localImageName = (asset: PreparedAsset) => `${asset.role.replaceAll("_", "-")}.png`;
  const valid = Boolean(current.trim()) && missing.length === 0;
  const selectedAssets = new Map(prepared.map((asset) => [asset.role, asset]));

  async function work(task: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError("");
    setMessage("");
    try { await task(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "This action failed."); }
    finally { setPending(false); }
  }

  function save() {
    void work(async () => {
      const missing = [...checkPromptConstraints(spec, text.concise), ...checkPromptConstraints(spec, text.detailed)];
      if (missing.length) throw new Error("Restore the protected constraints in both prompt lengths before saving.");
      const saved = await saveVisionVersion(id, { ...prompt, ...text, label, missing, edited: text.concise !== prompt.concise || text.detailed !== prompt.detailed });
      if (!saved) throw new Error("Could not save this prompt version.");
      setVersions((previous) => [saved, ...previous]);
      setLabel("");
      setMessage("Prompt version saved.");
    });
  }

  return (
    <Panel className="mt-5">
      <PanelHeader title="Rendering brief" />
      <div className="grid gap-4 p-4">
        <div className="grid max-w-xl gap-3 sm:grid-cols-2">
          <Field label="Image tool">
            {(fieldId) => <Select id={fieldId} value={prompt.target} onChange={(e) => onTarget(e.target.value as PromptTarget)}>
              {Object.entries(visionTargets).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>}
          </Field>
          <Field label="Prompt length">
            {(fieldId) => <Select id={fieldId} value={selected} onChange={(e) => setSelected(e.target.value === "concise" ? "concise" : "detailed")}>
              <option value="detailed">Detailed</option><option value="concise">Concise</option>
            </Select>}
          </Field>
        </div>
        <Field label="Enhanced prompt">
          {(fieldId) => <Textarea id={fieldId} value={current} spellCheck={false} maxLength={selected === "concise" ? 8000 : 20000}
            className="min-h-52 bg-surface" onChange={(e) => setText({ ...text, [selected]: e.target.value })} />}
        </Field>
        {missing.length ? <Notice tone="warn" title="Restore these protected constraints before export">
          <ul className="list-disc pl-5">{missing.map((line) => <li key={line}>{line}</li>)}</ul>
        </Notice> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={!valid || pending} variant="primary" onClick={() => void work(async () => {
            await navigator.clipboard.writeText(current);
            setMessage("Prompt copied.");
          })}><Clipboard aria-hidden />Copy enhanced prompt</Button>
          {primary ? <Button disabled={pending} onClick={() => void work(async () => {
            if (structural) downloadFile(structural.blob, localImageName(structural));
            else downloadFile(await loadVisionImage(primary), primary.name);
          })}><Download aria-hidden />{structural ? "Download prepared reference" : "Download original reference"}</Button> : null}
          {geometryCapture ? <Button onClick={() => downloadFile(geometryCapture, "model-view.png")}><Download aria-hidden />Download model view</Button> : null}
          <Button asChild><a href="https://chatgpt.com/" target="_blank" rel="noreferrer">Open ChatGPT <ArrowUpRight aria-hidden /></a></Button>
          {primary ? <Button disabled={!valid || !aiAvailable} onClick={() => onVerify(current)}><ScanLine aria-hidden />Check generated result</Button> : null}
        </div>
        {primary ? <p className="text-sm text-ink-muted">
          Attach {structural ? `the original and the ${structural.role.replaceAll("_", " ")}` : "the original"}{geometryCapture ? " and the model view" : ""} when pasting the prompt into ChatGPT. These images guide composition and do not guarantee geometry.
        </p> : null}
        {message ? <p className="text-sm text-accent" role="status">{message}</p> : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <details className="rounded-md border border-line">
          <summary className="min-h-11 cursor-pointer px-3 py-3 text-sm font-medium text-ink">Downloads and prompt versions</summary>
          <div className="grid gap-3 border-t border-line p-3">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={!valid} onClick={() => downloadFile(new Blob([current], { type: "text/plain" }), "enhanced-prompt.txt")}>Prompt TXT</Button>
              <Button size="sm" disabled={!prompt.constraints} onClick={() => downloadFile(new Blob([prompt.constraints], { type: "text/plain" }), "architectural-constraints.txt")}>Constraints TXT</Button>
              {primary && structural ? <Button size="sm" disabled={pending} onClick={() => void work(async () => downloadFile(await loadVisionImage(primary), primary.name))}>Original image</Button> : null}
              <Button size="sm" disabled={!valid || pending} onClick={() => void work(async () => {
                const { buildRenderingPackage } = await import("./export/package");
                const files = await Promise.all(assets.map(async (asset, index) => ({ name: `source-${index + 1}-${asset.name}`, blob: await loadVisionImage(asset) })));
                for (const asset of selectedAssets.values()) files.push({ name: localImageName(asset), blob: asset.blob });
                if (geometryCapture) files.push({ name: "geometry-reference.png", blob: geometryCapture });
                const zip = await buildRenderingPackage({ title: "Studio rendering package", files, prompt: { ...prompt, ...text, detailed: current }, spec, answers, analysis });
                downloadFile(zip, "studio-rendering-package.zip");
              })}>Rendering ZIP</Button>
              {aiAvailable && prompt.target !== "midjourney" ? <Button size="sm" disabled={!valid || pending} onClick={() => void work(async () => {
                const refined = await visionRequest<CompiledPrompt>("refine", { sessionId: id, spec, compiled: { ...prompt, ...text, missing: [] } });
                setText({ concise: refined.concise, detailed: refined.detailed });
                setMessage("Prompt wording refined.");
              })}>Refine wording with Gemini</Button> : null}
            </div>
            {prompt.negative ? <p className="break-words text-sm text-ink-muted">Negative prompt · {prompt.negative}</p> : null}
            {prompt.assumptions ? <pre className="whitespace-pre-wrap break-words font-sans text-sm text-ink-muted">{prompt.assumptions}</pre> : null}
            <div className="grid max-w-xl items-end gap-2 sm:grid-cols-[1fr_auto]">
              <Field label="Version label">{(fieldId) => <Input id={fieldId} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} placeholder="Optional label" />}</Field>
              <Button disabled={!valid || pending} onClick={save}>Save version</Button>
            </div>
            {versions.length ? <Field label="Compare with a saved version">{(fieldId) => <Select id={fieldId} value={compare} onChange={(e) => setCompare(e.target.value)}>
              <option value="">Choose a version</option>
              {versions.map((version, index) => <option key={version.id} value={version.id}>{version.label || `Version ${versions.length - index}`} · {visionTargets[version.target]}</option>)}
            </Select>}</Field> : null}
            {prior ? (
              <div className="grid gap-2">
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface p-3 font-sans text-sm">{prior[selected]}</pre>
                <Button size="sm" className="justify-self-start" onClick={() => setText({ concise: prior.concise, detailed: prior.detailed })}>Use this wording</Button>
              </div>
            ) : null}
          </div>
        </details>
      </div>
    </Panel>
  );
}
