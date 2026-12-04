"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, FileImage, ScanLine, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice, PageHeader, Panel, PanelHeader, Spinner } from "@/components/ui/misc";
import { buildingFromSketch } from "@/lib/geometry/building";
import { roomFromDimensions } from "@/lib/geometry/room";
import type { StructuralEvidence } from "@/lib/image-processing/structural-plan";
import { compilePrompt, manualDesignSpec } from "@/lib/vision/compiler";
import { DELIVERABLES, DELIVERY_PROFILES, automaticPlanStyle, intendedDeliverables, isSheetDeliverable, sheetPaperFromInstruction, unseenGeometryNote, type Deliverable } from "@/lib/vision/deliverables";
import { prefillAnswers, selectQuestions } from "@/lib/vision/questions";
import { planRendering, RENDER_METHODS } from "@/lib/vision/render-method";
import { validateGeometry } from "@/lib/geometry/validate";
import type { AnalyzeRequest, ResolveRequest, VerifyRequest } from "@/lib/vision/requests";
import { ImageKind, MAX_SOURCES, TaskMode, TASK_MODE_LABELS, type Analysis, type DesignSpec, type Geometry, type SpecFact, type VerificationReport } from "@/lib/vision/schemas";
import { deleteVisionSession, removeVisionAsset, saveReviewedProjectModel, saveVisionReport } from "./actions";
import { encodeVisionImage, inspectVisionImage, loadVisionImage, REQUEST_IMAGE_BUDGET, saveVisionImage, visionRequest } from "./browser";
import { BuildingPanel } from "./building-panel";
import { SketchModelPanel } from "./sketch-model-panel";
import { applySketchModel, buildSketchModel } from "@/lib/vision/sketch-model";
import { findDuplicates, type DuplicateMatch } from "@/lib/image-processing/sketch";
import { fingerprintReference } from "@/lib/image-processing/structural";
import type { PreparedAsset } from "./prepare/prepare-panel";
import { PromptDelivery } from "./prompt-delivery";
import { ClarificationQuestion } from "./questions";
import { PlanPanel } from "./plan-panel";
import { ReferencePreview, useVisionAsset } from "./reference-preview";
import { proposedAnnotations, Scope } from "./scope";
import type { VisionAsset, VisionInput, VisionVersion } from "./session";
import { useVisionSession } from "./use-session";
import { Verification, type SavedReport } from "./verification";

const PreparePanel = dynamic(() => import("./prepare/prepare-panel").then((module) => module.PreparePanel), { ssr: false });
const ConstraintEditor = dynamic(() => import("./editor/constraint-editor").then((module) => module.ConstraintEditor), { ssr: false });
const GeometryStudio = dynamic(() => import("./geometry3d/geometry-studio").then((module) => module.GeometryStudio), { ssr: false });
const SheetStudio = dynamic(() => import("./sheets/sheet-studio").then((module) => module.SheetStudio), { ssr: false });
const emptyAnnotations: NonNullable<VisionInput["state"]["annotations"]> = [];
const emptyTransforms: NonNullable<VisionInput["state"]["transforms"]> = [];

const imageTypes = { floor_plan: "Floor plan", site_plan: "Site plan", elevation: "Elevation", section: "Section", hand_sketch: "Hand sketch", concept_sketch: "Concept sketch", interior_photo: "Interior photograph", exterior_photo: "Exterior photograph", model_screenshot: "Model screenshot", render: "Render", furniture_sketch: "Furniture sketch", landscape_layout: "Landscape drawing", material_reference: "Material sample", colour_reference: "Colour sample", other: "Other or unknown" } as const;

function StudioDetails({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="group min-w-0 rounded-lg border border-line bg-raised" open={open}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium text-ink">
        {title}<ChevronDown className="size-4 text-ink-muted transition-transform duration-200 ease-[var(--ease-out)] group-open:rotate-180" aria-hidden />
      </summary>
      <div className="grid min-w-0 gap-3 border-t border-line p-3">{children}</div>
    </details>
  );
}

function RoomSetup({ onCreate }: { onCreate(geometry: Geometry): void }) {
  const [message, setMessage] = useState("");
  return (
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const [length, width, height, wallThickness] = ["length", "width", "height", "thickness"].map((key) => Number(data.get(key)));
      if ([length, width, height, wallThickness].some((value) => !Number.isFinite(value) || value <= 0) || wallThickness >= Math.min(length, width)) {
        setMessage("Enter four positive measurements and a wall thickness smaller than both plan dimensions.");
        return;
      }
      setMessage("");
      onCreate(roomFromDimensions({ length, width, height, wallThickness, units: "m" }));
    }}>
      <p className="text-sm text-ink-muted">Use confirmed dimensions to make a simple rectangular room reference. The lengths are measured between wall centrelines.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {([["length", "Length"], ["width", "Width"], ["height", "Height"], ["thickness", "Wall thickness"]] as const).map(([name, label]) =>
          <Field key={name} label={`${label} (m)`}>{(inputId) => <Input id={inputId} name={name} type="number" step="any" min="0.001" max="1000" required />}</Field>
        )}
      </div>
      {message ? <Notice tone="danger">{message}</Notice> : null}
      <Button type="submit" className="justify-self-start">Create room reference</Button>
    </form>
  );
}

export function VisionStudio({ id, ownerId, initial, updatedAt, assets: initialAssets, projects, projectFacts, aiAvailable, aiBlocked, versions, initialReport, reportHistory, sharedModel }: {
  id: string;
  ownerId: string;
  initial: VisionInput;
  updatedAt: string;
  assets: VisionAsset[];
  projects: { id: string; name: string }[];
  projectFacts: SpecFact[];
  aiAvailable: boolean;
  /** Why drawing analysis is unavailable, when it is. */
  aiBlocked?: "server" | "off" | "consent" | null;
  versions: VisionVersion[];
  initialReport: SavedReport | null;
  reportHistory: VerificationReport[];
  sharedModel: { geometry: Geometry; updatedAt: string } | null;
}) {
  const { draft, flush, recover, recovery, status, update } = useVisionSession(id, ownerId, initial, updatedAt);
  const [assets, setAssets] = useState(initialAssets);
  const [prepared, setPrepared] = useState<PreparedAsset[]>([]);
  const [geometryCapture, setGeometryCapture] = useState<Blob>();
  const [projectModel, setProjectModel] = useState(sharedModel);
  const [evidence, setEvidence] = useState<StructuralEvidence>();
  const [shareEvidence, setShareEvidence] = useState(false);
  const [manualKind, setManualKind] = useState<Analysis["imageKind"]>();
  const [taste, setTaste] = useState<NonNullable<DesignSpec["tasteProfile"]> | "">(initial.state.spec?.tasteProfile ?? "");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [report, setReport] = useState(initialReport);
  const [history, setHistory] = useState(reportHistory);
  const [verifyOpen, setVerifyOpen] = useState(Boolean(initialReport));
  const [verificationPrompt, setVerificationPrompt] = useState<string>();
  const abort = useRef<AbortController | null>(null);
  const sourceInput = useRef<HTMLInputElement>(null);
  const { state } = draft;
  const sources = assets.filter((asset) => asset.role === "source");
  const primary = sources[0];
  const { reference, failed } = useVisionAsset(primary);
  // Local perceptual fingerprints: photos of the same drawing are flagged, never discarded.
  const [prints, setPrints] = useState<Record<string, string[]>>({});
  const sourceKey = sources.map((asset) => asset.id).join(",");
  useEffect(() => {
    const missing = sources.filter((asset) => !prints[asset.id]);
    if (sources.length < 2 || !missing.length) return;
    const controller = new AbortController();
    void (async () => {
      for (const asset of missing) {
        try {
          const blob = reference?.id === asset.id ? reference.blob : await loadVisionImage(asset);
          const print = await fingerprintReference(blob, controller.signal);
          setPrints((current) => ({ ...current, [asset.id]: print }));
        } catch {
          if (controller.signal.aborted) return;
        }
      }
    })();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute only when the set of sources changes
  }, [sourceKey, reference?.id]);
  const duplicates: DuplicateMatch[] = sources.length > 1 && sources.every((asset) => prints[asset.id])
    ? findDuplicates(sources.map((asset) => prints[asset.id])) : [];
  const analysis = state.analysis;
  const deliverables = intendedDeliverables(draft.instruction, analysis?.deliverables, state.deliverableOverride);
  const sheet = deliverables.find(isSheetDeliverable);
  const sheetPaper = sheet ? sheetPaperFromInstruction(draft.instruction) : null;
  const mode = draft.mode === "custom" && deliverables.includes("rendered_floor_plan") ? "render_floor_plan" : draft.mode;
  const kind = manualKind ?? analysis?.imageKind ?? (draft.mode === "render_floor_plan" || /\b(?:this|the attached|my) floor plan\b/i.test(draft.instruction)
    ? "floor_plan" : /\b(?:this|the attached|my) site plan\b/i.test(draft.instruction) ? "site_plan" : "other");
  const planStyle = automaticPlanStyle(draft.instruction, deliverables, kind);
  const geometryNote = unseenGeometryNote(deliverables, kind);
  const recommendedView = deliverables.map((type) => DELIVERY_PROFILES[type].view).find(Boolean);
  const annotations = state.annotations ?? emptyAnnotations;
  const answers = state.answers ?? {};
  const questions = analysis ? selectQuestions(analysis, draft.depth, projectFacts, answers, draft.instruction) : [];
  const project = projects.find((p) => p.id === draft.projectId);
  const target = state.target ?? "chatgpt";
  const spec = state.spec;
  // Plan outlines read from the drawings become a building model; aspect ratios place them in plan.
  const aspectKey = sources.map((asset) => asset.width && asset.height ? asset.width / asset.height : 4 / 3).join(",");
  const building = useMemo(() => state.sketchModel ? buildingFromSketch(state.sketchModel, aspectKey.split(",").map(Number)) : null,
    [state.sketchModel, aspectKey]);
  const geometry = state.geometry ?? projectModel?.geometry ?? building?.geometry ?? spec?.geometry ?? null;
  const fromDrawings = Boolean(building?.geometry && geometry === building.geometry);
  const compiled = spec && compilePrompt(spec, target);
  const rendering = planRendering({
    deliverables, imageKind: kind, planStyleAvailable: Boolean(planStyle),
    geometryReady: Boolean(geometry && validateGeometry(geometry).ok),
  });
  const canAnalyse = sources.length > 0 || Boolean(sheet && projectFacts.length);
  // Before analysis the page asks for three things: references, an instruction and Analyse.
  const [reviewOpen, setReviewOpen] = useState(false);
  const showReview = reviewOpen || !aiAvailable || Boolean(analysis || state.sketchModel || state.geometry || spec || projectModel || annotations.length);

  const updateState = (patch: Partial<VisionInput["state"]>) =>
    update((current) => ({ ...current, state: { ...current.state, ...patch } }));

  function changeInstruction(instruction: string) {
    update((current) => ({
      ...current, instruction, stage: "input", state: {
        ...current.state, analysis: undefined, answers: undefined, spec: undefined,
        annotations: current.state.annotations?.filter((item) => !item.elementId),
      },
    }));
  }

  async function run(message: string, work: (signal: AbortSignal) => Promise<void>) {
    if (abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setError("");
    setHint("");
    setPending(message);
    try {
      await work(controller.signal);
    } catch (reason) {
      if (controller.signal.aborted) setHint("Cancelled.");
      else setError(reason instanceof Error ? reason.message : "This action could not be completed.");
    } finally {
      abort.current = null;
      setPending("");
    }
  }

  function resetImageResults() {
    setPrepared([]);
    setEvidence(undefined);
    setGeometryCapture(undefined);
    update((current) => ({
      ...current, stage: "input", state: {
        target: current.state.target, deliverableOverride: current.state.deliverableOverride, geometry: current.state.geometry,
        annotations: current.state.annotations?.filter((item) => item.id.startsWith("text-")),
      },
    }));
  }

  function addSources(files: File[]) {
    void run("Saving references…", async () => {
      if (sources.length + files.length > MAX_SOURCES) throw new Error(`A Vision session accepts up to ${MAX_SOURCES} source images.`);
      for (const file of files) {
        const asset = await saveVisionImage(ownerId, id, file, "source");
        setAssets((current) => [...current, asset]);
        resetImageResults();
      }
    });
  }

  function removeSource(asset: VisionAsset) {
    void run("Removing reference…", async () => {
      if (!await removeVisionAsset(id, asset.id)) throw new Error("Could not remove the reference.");
      setAssets((current) => current.filter(({ id: assetId }) => assetId !== asset.id));
      resetImageResults();
    });
  }

  function analyze() {
    void run("Reading your references…", async (signal) => {
      if (!draft.instruction.trim() || !canAnalyse) throw new Error("Describe your request and add a reference or a project with confirmed sheet content.");
      if (!await flush()) throw new Error("Save this session before analysing it.");
      const images: AnalyzeRequest["images"] = [];
      const adapted = prepared.find((asset) => asset.role === "sketch_clean") ?? prepared.find((asset) => asset.role === "cleaned" || asset.role === "line_art");
      const withCleaned = shareEvidence && adapted && sources.length < MAX_SOURCES;
      const budget = Math.min(850_000, Math.floor(REQUEST_IMAGE_BUDGET / (sources.length + (withCleaned ? 1 : 0) || 1)));
      for (const asset of sources) {
        signal.throwIfAborted();
        images.push(await encodeVisionImage(reference?.id === asset.id ? reference.blob : await loadVisionImage(asset), budget));
      }
      const localEvidence: AnalyzeRequest["localEvidence"] = shareEvidence && (adapted || evidence || duplicates.length)
        ? {
            consent: true, structure: evidence, lines: evidence?.lines?.slice(0, 24),
            ...(duplicates.length ? { duplicates: duplicates.map(({ index, of, verdict }) => ({ index, of, verdict })) } : {}),
            ...(withCleaned ? { cleaned: await encodeVisionImage(adapted.blob, budget) } : {}),
          }
        : undefined;
      const request: AnalyzeRequest = {
        sessionId: id, images, instruction: draft.instruction, taskMode: mode, depth: draft.depth, localEvidence,
        deliverableOverride: state.deliverableOverride,
      };
      const result = await visionRequest<Analysis>("analyze", request, signal).catch((reason: unknown) => {
        if (signal.aborted) throw reason;
        const message = reason instanceof Error ? reason.message : "The analysis could not be completed.";
        throw new Error(`${message} Your references and instruction are kept: try Analyse again.`);
      });
      const prefilled = prefillAnswers(result, projectFacts);
      update((current) => ({
        ...current, stage: selectQuestions(result, current.depth, projectFacts, prefilled, current.instruction).length ? "clarify" : "constraints",
        state: {
          ...current.state, analysis: result, answers: prefilled, sketchModel: buildSketchModel(result) ?? undefined,
          annotations: [...proposedAnnotations(result), ...annotations.filter((item) => item.id.startsWith("text-"))],
          spec: undefined,
        },
      }));
      setHint("Analysis ready. Review protected elements and any important questions.");
    });
  }

  function buildPrompt(useAi: boolean) {
    void run(useAi ? "Resolving the rendering brief…" : "Compiling the rendering brief…", async (signal) => {
      if (!draft.instruction.trim()) throw new Error("Describe the change you want before building a prompt.");
      if (useAi && questions.some((question) => {
        const answer = answers[question.id];
        return question.required && (!answer || (answer.kind === "value" && (answer.value === "" || answer.value === "__custom" || Array.isArray(answer.value) && !answer.value.length)));
      })) throw new Error("Answer the required questions or mark their values unspecified.");
      if (!await flush()) throw new Error("Save this session before compiling it.");
      const request: ResolveRequest | null = useAi && analysis
        ? { sessionId: id, analysis, answers, annotations, deliverableOverride: state.deliverableOverride } : null;
      const result = request
        ? await visionRequest<DesignSpec>("resolve", request, signal)
        : manualDesignSpec(draft.instruction, annotations.filter((item) => item.label.trim()), projectFacts, deliverables);
      update((current) => ({
        ...current, stage: "prompt", state: {
          ...current.state, spec: applySketchModel({ ...result, tasteProfile: taste || result.tasteProfile }, current.state.sketchModel),
        },
      }));
      setHint("Rendering brief ready.");
    });
  }

  function shareReviewedGeometry() {
    if (!geometry || !project) return;
    const question = projectModel ? "Replace the reviewed model used by new Vision sessions for this project?"
      : "Save this model as the reviewed geometry for other Vision sessions in this project?";
    if (!window.confirm(question)) return;
    void run("Saving the reviewed model…", async () => {
      let saved = await saveReviewedProjectModel(id, geometry, projectModel?.updatedAt);
      const lost = saved.ok ? [] : saved.lost ?? [];
      if (lost.length > 0 && window.confirm(`This replaces confirmed architecture (${lost.join(", ")}). Remove it from the reviewed model?`)) {
        saved = await saveReviewedProjectModel(id, geometry, projectModel?.updatedAt, lost);
      }
      if (!saved.ok) throw new Error(saved.message);
      setProjectModel({ geometry, updatedAt: saved.updatedAt });
      setHint("Reviewed model saved to the project.");
    });
  }

  function verify(file: File, issue: string) {
    void run("Comparing the result with the original…", async (signal) => {
      if (!primary || !spec || !compiled) throw new Error("Prepare a prompt with a source image before checking a result.");
      if (!await flush()) throw new Error("Save this session before checking the result.");
      const checked = await inspectVisionImage(file);
      const budget = Math.min(850_000, Math.floor(REQUEST_IMAGE_BUDGET / (sources.length + 1)));
      const originals: VerifyRequest["images"] = [];
      for (const asset of sources) {
        signal.throwIfAborted();
        originals.push(await encodeVisionImage(reference?.id === asset.id ? reference.blob : await loadVisionImage(asset), budget));
      }
      const request: VerifyRequest = {
        sessionId: id, images: [...originals, await encodeVisionImage(file, budget)],
        spec, prompt: verificationPrompt ?? compiled.detailed, issue: issue.trim() || undefined,
      };
      const next = await visionRequest<VerificationReport>("verify", request, signal);
      if (report) setHistory((previous) => [report.report, ...previous].slice(0, 5));
      setReport({ report: next, assetId: null });
      const render = await saveVisionImage(ownerId, id, file, "render", checked);
      setAssets((current) => [...current, render]);
      setReport({ report: next, assetId: render.id });
      if (!await saveVisionReport(id, render.id, next)) throw new Error("The comparison is ready but could not be saved.");
      update((current) => ({ ...current, stage: "verify" }));
    });
  }

  return (
    <>
      <Link href="/app/vision" className="mb-2 inline-flex min-h-10 items-center gap-2 text-sm text-ink-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Vision sessions</Link>
      <PageHeader title={draft.title || "Vision session"} description={project ? `Project · ${project.name}` : "Independent Vision session"}
        actions={<span className="max-w-72 text-xs text-ink-muted" role="status">{status}</span>} />
      {recovery ? (
        <Notice tone="warn" className="mb-4" title="An unsaved browser draft is available">
          <div className="mt-1 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => recover(true)}>Restore browser draft</Button>
            <Button size="sm" variant="ghost" onClick={() => recover(false)}>Use saved session</Button>
          </div>
        </Notice>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(22rem,0.85fr)]">
        <Panel className="min-w-0 overflow-hidden">
          <PanelHeader title="Source references" action={<span className="num text-xs text-ink-muted">{sources.length}/{MAX_SOURCES}</span>} />
          <div className="grid gap-3 p-3 md:p-4">
            <input ref={sourceInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload source images" className="sr-only"
              tabIndex={-1} multiple onChange={(e) => {
                const files = Array.from(e.currentTarget.files ?? []);
                e.currentTarget.value = "";
                if (files.length) addSources(files);
              }} />
            {reference && primary ? (
              <div className="rounded-lg bg-surface p-1.5 text-center md:border md:border-line md:p-2"><ReferencePreview asset={primary} url={reference.url} /></div>
            ) : (
              <div className="grid min-h-40 place-content-center justify-items-center gap-2 rounded-md border border-dashed border-line-strong bg-surface p-5 text-center">
                <FileImage className="size-6 text-accent" aria-hidden />
                <p className="text-sm font-medium text-ink">{failed ? "Could not load the source preview" : primary ? "Loading your reference…" : "Add an architectural reference"}</p>
                <p className="text-xs text-ink-muted">{primary ? "Your source stays in private storage." : "PNG, JPEG, or WebP · up to 25 MB each"}</p>
              </div>
            )}
            {sources.length ? <ul className="divide-y divide-line rounded-md border border-line">
              {sources.map((asset, index) => <li key={asset.id} className="flex min-h-11 items-center gap-2 px-3 py-1 text-sm">
                <span className="min-w-0 grow break-all">{asset.name}</span>
                {index === 0 ? <span className="text-xs text-ink-muted">Primary</span> : null}
                {duplicates.filter((match) => match.index === index).map((match) => (
                  <span key={match.of} className="text-xs text-clay" title="Kept: a second photo can show labels or corners the first one missed.">
                    {match.verdict === "same_drawing" ? `Same drawing as ${match.of + 1}` : `Similar to ${match.of + 1}`}
                  </span>
                ))}
                <Button size="icon-sm" variant="ghost" disabled={Boolean(pending)} aria-label={`Remove ${asset.name}`} onClick={() => removeSource(asset)}><Trash2 aria-hidden /></Button>
              </li>)}
            </ul> : null}
            <Button disabled={Boolean(pending) || sources.length >= MAX_SOURCES} className="justify-self-start" onClick={() => sourceInput.current?.click()}><Upload aria-hidden /> {sources.length ? "Add reference" : "Upload image"}</Button>
            {reference && primary ? <StudioDetails title="Prepare reference images">
              <PreparePanel key={primary.id} imageUrl={reference.url} width={primary.width ?? 640}
                height={primary.height ?? 480} imageBlob={reference.blob} imageKind={kind} mode={mode}
                planStyle={planStyle} planMaterials={spec?.scene.materials}
                transforms={state.transforms ?? emptyTransforms} annotations={annotations}
                onTransformsChange={(transforms) => updateState({ transforms })}
                onAssets={setPrepared} onEvidence={setEvidence} />
            </StudioDetails> : null}
          </div>
        </Panel>
        <Panel className="min-w-0">
          <PanelHeader title="Rendering request" />
          <div className="grid gap-4 p-4">
            <Field label="What do you want to change?" hint="Describe the result you want and anything that must stay in place.">
              {(fieldId, hintId) => <Textarea id={fieldId} aria-describedby={hintId} className="min-h-32 resize-y scroll-mt-24" data-instruction
                placeholder="Render this elevation in soft morning light. Keep the roofline and window positions."
                value={draft.instruction} maxLength={4000} disabled={Boolean(pending)} onChange={(e) => changeInstruction(e.target.value)} />}
            </Field>
            {deliverables.length ? <p className="text-sm text-ink-muted" aria-live="polite">
              {deliverables.map((type) => DELIVERY_PROFILES[type].label).join(" · ")}
            </p> : null}
            {geometryNote && !analysis?.limitations.includes(geometryNote) ? <Notice>{geometryNote}</Notice> : null}
            {aiAvailable ? (
              <>
                <p className="text-xs text-ink-muted">Analyse sends your instruction and references to Gemini under your AI privacy settings.</p>
                <Button variant="primary" disabled={Boolean(pending) || !canAnalyse || !draft.instruction.trim()} className="justify-self-start" onClick={analyze}><ScanLine aria-hidden />{sources.length ? "Analyse references" : "Analyse brief"}</Button>
                {!showReview ? <Button variant="ghost" size="sm" className="justify-self-start" disabled={Boolean(pending) || !draft.instruction.trim()}
                  onClick={() => setReviewOpen(true)}>Continue without analysis</Button> : null}
              </>
            ) : (
              <Notice tone="warn" title="Your drawings will not be analysed">
                {aiBlocked === "server" ? "Drawing analysis is not set up on this server (no Gemini key), so rooms, shapes and questions cannot be read from your sketches. "
                  : aiBlocked === "consent" ? "Drawing analysis needs your consent to send references to Google Gemini. "
                  : "Drawing analysis is turned off in your AI settings. "}
                A prompt built now contains only your instruction and what you mark yourself.{" "}
                {aiBlocked !== "server" ? <Link href="/app/settings" className="font-medium text-accent underline">Open AI settings</Link> : null}
              </Notice>
            )}
            <StudioDetails title="Advanced settings">
              {deliverables.length ? <RenderingApproach plan={rendering} /> : null}
              <Field label="Deliverable">{(fieldId) => <Select id={fieldId} value={state.deliverableOverride ?? ""} disabled={Boolean(pending)}
                onChange={(event) => {
                  const override = event.target.value as Deliverable | "";
                  updateState({ deliverableOverride: override || undefined, analysis: undefined, answers: undefined, spec: undefined });
                }}>
                <option value="">Detect from request</option>
                {DELIVERABLES.map((type) => <option key={type} value={type}>{DELIVERY_PROFILES[type].label}</option>)}
              </Select>}</Field>
              <Field label="Session name">{(fieldId) => <Input id={fieldId} value={draft.title} maxLength={160} onChange={(e) => update((current) => ({ ...current, title: e.target.value }))} />}</Field>
              <Field label="Workflow">{(fieldId) => <Select id={fieldId} value={draft.mode} disabled={Boolean(pending)} onChange={(e) => {
                const mode = TaskMode.parse(e.target.value);
                update((current) => ({ ...current, mode, state: { ...current.state, analysis: undefined, answers: undefined, spec: undefined } }));
              }}>
                {TaskMode.options.map((mode) => <option key={mode} value={mode}>{TASK_MODE_LABELS[mode]}</option>)}
              </Select>}</Field>
              <Field label="Question depth">{(fieldId) => <Select id={fieldId} value={draft.depth} disabled={Boolean(pending)} onChange={(e) => {
                const depth = e.target.value as VisionInput["depth"];
                update((current) => ({ ...current, depth, state: { ...current.state, spec: undefined } }));
              }}><option value="quick">Quick</option><option value="guided">Guided</option><option value="precision">Precision</option></Select>}</Field>
              <Field label="Reference type">{(fieldId) => <Select id={fieldId} value={kind} onChange={(e) => setManualKind(ImageKind.parse(e.target.value))}>
                {ImageKind.options.map((item) => <option key={item} value={item}>{imageTypes[item]}</option>)}
              </Select>}</Field>
              <Field label="Creative direction">{(fieldId) => <Select id={fieldId} value={taste} onChange={(e) => {
                const next = e.target.value as typeof taste;
                setTaste(next);
                if (spec) updateState({ spec: { ...spec, tasteProfile: next || undefined } });
              }}><option value="">Follow the request</option><option value="faithful">Reference-faithful</option><option value="editorial">Editorial photography</option><option value="conceptual">Concept illustration</option></Select>}</Field>
              {aiAvailable ? <label className="flex items-start gap-2 text-sm text-ink-muted">
                <input type="checkbox" className="mt-1 size-4" checked={shareEvidence} onChange={(e) => setShareEvidence(e.target.checked)} />
                Include prepared reference details on the next Gemini analysis.
              </label> : null}
            </StudioDetails>
          </div>
        </Panel>
      </div>
      {pending ? <div className="mt-4 flex items-center gap-3 text-sm text-ink-muted" role="status"><Spinner />{pending}{pending.startsWith("Reading") || pending.startsWith("Resolving") || pending.startsWith("Comparing") ? <Button variant="ghost" size="sm" onClick={() => abort.current?.abort()}>Cancel</Button> : null}</div> : null}
      {error ? <Notice tone="danger" className="mt-4">{error}</Notice> : null}
      {hint ? <div className="mt-3 flex items-center gap-2 text-sm text-accent" role="status"><Check aria-hidden className="size-4" />{hint}</div> : null}
      {analysis ? <PlanPanel analysis={analysis} instruction={draft.instruction} imageCount={sources.length} facts={projectFacts} /> : null}
      {analysis ? <Panel className="mt-5">
        <PanelHeader title="Analysis" />
        <div className="grid gap-3 p-4">
          <p className="text-sm text-ink">{analysis.designIntent}</p>
          <p className="text-xs text-ink-muted">{imageTypes[analysis.imageKind]} · Suggested workflow {TASK_MODE_LABELS[analysis.recommendedMode].toLowerCase()}</p>
          {analysis.conflicts.length || analysis.limitations.length || analysis.uncertainDimensions.length ? <StudioDetails title="Review evidence and uncertainties">
            <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
              {analysis.conflicts.map((item, index) => <li key={`conflict-${index}`}>{item.description}</li>)}
              {analysis.uncertainDimensions.map((item, index) => <li key={`dimension-${index}`}>{item.label} · {item.reason}</li>)}
              {analysis.limitations.map((item, index) => <li key={`limit-${index}`}>{item}</li>)}
            </ul>
          </StudioDetails> : null}
          {questions.map((question) => (
            <ClarificationQuestion key={question.id} question={question} answer={answers[question.id]}
              onChange={(value) => updateState({ answers: { ...answers, [question.id]: value }, spec: undefined })} />
          ))}
        </div>
      </Panel> : null}
      {showReview ? <Panel className="mt-5">
        <PanelHeader title={analysis || state.sketchModel ? "Review and model" : "Protect and refine"} />
        <div className="grid gap-4 p-4">
          <StudioDetails title="What to keep or change" open={Boolean(analysis) || undefined}>
            <Scope key={analysis?.designIntent ?? "manual"} analysis={analysis} annotations={annotations} onChange={(items) => updateState({ annotations: items, spec: undefined })} />
          </StudioDetails>
          {reference && primary ? <StudioDetails title="Mark regions on the drawing">
            <ConstraintEditor key={primary.id} imageUrl={reference.url} width={primary.width ?? 640} height={primary.height ?? 480}
              elements={analysis?.elements} annotations={annotations.filter((item) => item.points.some(([x, y]) => x || y))}
              onChange={(items) => updateState({ annotations: [...annotations.filter((item) => !item.points.some(([x, y]) => x || y)), ...items], spec: undefined })} />
          </StudioDetails> : null}
          {state.sketchModel ? <StudioDetails title={`Sketch model · ${state.sketchModel.spaces.length} elements`}>
            <SketchModelPanel model={state.sketchModel} onChange={(sketchModel) => updateState({ sketchModel, spec: undefined })}
              sources={sources.map((asset, index) => ({ index, name: `Reference ${index + 1}`, url: (reference?.id === asset.id ? reference.url : asset.url) ?? undefined }))} />
          </StudioDetails> : null}
          <StudioDetails title={fromDrawings ? "3D model from the drawings" : "3D reference"} open={fromDrawings || undefined}>
            {building && state.sketchModel && (fromDrawings || !building.geometry) ?
              <BuildingPanel model={state.sketchModel} report={building.report} onChange={(sketchModel) => updateState({ sketchModel, spec: undefined })} /> : null}
            {building?.geometry && !fromDrawings ? <Button size="sm" variant="secondary" className="justify-self-start" disabled={Boolean(pending)}
              onClick={() => { setGeometryCapture(undefined); updateState({ geometry: building.geometry }); }}>Use the model built from these drawings</Button> : null}
            {geometry ? <>
              {geometry === projectModel?.geometry ? <p className="text-sm text-ink-muted">Using the project’s reviewed model.</p> :
                geometry === spec?.geometry ? <Notice>Check the suggested model against the source before using or sharing it.</Notice> :
                fromDrawings ? <p className="text-sm text-ink-muted">Built from the outlines in the sketch model. Correct a room there and the model follows.</p> : null}
              <GeometryStudio geometry={geometry} recommendationKey={draft.instruction}
                recommendedView={fromDrawings && (!recommendedView || recommendedView === "human-eye" || recommendedView === "perspective") ? "isometric" : recommendedView}
                onChange={(value) => { setGeometryCapture(undefined); updateState({ geometry: value }); }} onCapture={setGeometryCapture} />
              {project && geometry !== projectModel?.geometry ? <Button disabled={Boolean(pending)} className="justify-self-start"
                onClick={shareReviewedGeometry}>Save reviewed model to project</Button> : null}
            </>
              : state.sketchModel ? <Notice>No room outline could be placed in plan yet, so there is no model. Analyse a plan view, or correct the sketch model.</Notice>
              : <RoomSetup onCreate={(value) => updateState({ geometry: value })} />}
          </StudioDetails>
          <div className="flex flex-wrap gap-2">
            {aiAvailable && analysis ? <Button variant="primary" disabled={Boolean(pending)} onClick={() => buildPrompt(true)}>Resolve and compile <ArrowRight aria-hidden /></Button> : null}
            <Button variant={aiAvailable && analysis ? "secondary" : "primary"} disabled={Boolean(pending) || !draft.instruction.trim()} onClick={() => buildPrompt(false)}>Build prompt manually <ArrowRight aria-hidden /></Button>
          </div>
        </div>
      </Panel> : null}
      {sheet ? <div className="mt-5"><StudioDetails title="Assemble presentation sheet">
        <SheetStudio key={sheet} projectTitle={project?.name ?? draft.title} kind={sheet} spec={spec}
          initialSize={sheetPaper?.size} initialOrientation={sheetPaper?.orientation}
          confirmedFacts={projectFacts} assets={sources.flatMap((asset) => {
            const src = reference?.id === asset.id ? reference.url : asset.url;
            return src ? [{ id: asset.id, label: asset.name, src }] : [];
          })} />
      </StudioDetails></div> : null}
      {compiled && spec && !analysis && !state.sketchModel ? <Notice className="mt-5" title="Built without drawing analysis">
        This prompt contains your instruction and what you marked yourself. Nothing was read from the drawings, so it does not describe their rooms or shapes.
      </Notice> : null}
      {compiled && spec ? <div id="vision-prompt" className="scroll-mt-20"><PromptDelivery id={id} spec={spec} prompt={compiled} initialVersions={versions}
        onTarget={(next) => updateState({ target: next })} assets={sources} prepared={prepared}
        geometryCapture={geometryCapture} analysis={analysis ?? null} answers={answers} onVerify={(prompt) => {
          setVerificationPrompt(prompt);
          setVerifyOpen(true);
        }}
        aiAvailable={aiAvailable} /></div> : null}
      {verifyOpen ? <Verification key={report?.assetId ?? "new"} saved={report} asset={assets.find((asset) => asset.id === report?.assetId)}
        canVerify={aiAvailable && Boolean(primary && compiled)} busy={Boolean(pending)} onVerify={verify}
        spec={spec ?? null} prompt={verificationPrompt ?? compiled?.detailed ?? ""} history={history} /> : null}
      <div className="mt-6">
        <StudioDetails title="Manage session">
          <Button className="justify-self-start" variant="danger" disabled={Boolean(pending)} onClick={() => {
            if (window.confirm("Permanently delete this Vision session and its private references?")) {
              void deleteVisionSession(id).then((ok) => {
                if (ok === false) setError("Could not delete this session.");
              }).catch(() => setError("Could not delete this session."));
            }
          }}><Trash2 aria-hidden />Delete session</Button>
        </StudioDetails>
      </div>
      <MobileNextStep pending={pending} onCancel={pending ? () => abort.current?.abort() : undefined} step={
        !sources.length ? { label: "Upload a drawing", icon: <Upload aria-hidden />, run: () => sourceInput.current?.click() }
        : !draft.instruction.trim() ? { label: "Describe the change", run: () => {
            const field = document.querySelector<HTMLTextAreaElement>("[data-instruction]");
            field?.scrollIntoView({ behavior: scrollBehaviour(), block: "center" });
            field?.focus({ preventScroll: true });
          } }
        : compiled ? { label: "Open the prompt", run: () => document.getElementById("vision-prompt")?.scrollIntoView({ behavior: scrollBehaviour() }) }
        : aiAvailable && !analysis && canAnalyse ? { label: "Analyse with Gemini", icon: <ScanLine aria-hidden />, run: analyze }
        : { label: aiAvailable && analysis ? "Resolve and build prompt" : "Build the prompt", after: <ArrowRight aria-hidden />, run: () => buildPrompt(Boolean(aiAvailable && analysis)) }
      } />
    </>
  );
}

const scrollBehaviour = (): ScrollBehavior => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** Phones: the next step of the session, within thumb reach above the tab bar. */
function MobileNextStep({ step, pending, onCancel }: {
  step: { label: string; icon?: ReactNode; after?: ReactNode; run(): void };
  pending: string;
  onCancel?: () => void;
}) {
  return (
    <>
      <div aria-hidden className="h-20 md:hidden" />
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line/70 bg-canvas/90 px-4 py-2.5 backdrop-blur-md md:hidden">
        {pending ? (
          <div className="flex h-12 items-center gap-3 text-sm text-ink-muted" role="status">
            <Spinner /><span className="min-w-0 flex-1 truncate">{pending}</span>
            {onCancel && (pending.startsWith("Reading") || pending.startsWith("Resolving") || pending.startsWith("Comparing"))
              ? <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button> : null}
          </div>
        ) : (
          <Button variant="primary" className="h-12 w-full rounded-full text-[15px]" onClick={step.run}>
            {step.icon}{step.label}{step.after}
          </Button>
        )}
      </div>
    </>
  );
}

/** How each part of the request will be produced: deterministic engines first where they fit. */
function RenderingApproach({ plan }: { plan: ReturnType<typeof planRendering> }) {
  return (
    <div className="grid gap-2 rounded-md border border-line bg-surface p-3">
      <p className="text-[13px] font-medium text-ink">How this will be produced</p>
      <ol className="grid gap-2">
        {plan.steps.map((step) => (
          <li key={step.method} className="grid gap-0.5 text-sm">
            <span className={step.role === "primary" ? "font-medium text-ink" : "text-ink-muted"}>
              {step.role === "primary" ? "" : "Then, optionally: "}{RENDER_METHODS[step.method].label}
            </span>
            <span className="text-xs text-ink-muted">{step.reason} {RENDER_METHODS[step.method].detail}</span>
          </li>
        ))}
      </ol>
      {plan.note ? <p className="text-xs text-warn">{plan.note}</p> : null}
    </div>
  );
}
