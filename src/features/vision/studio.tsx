"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown, FileImage, Redo2, ScanLine, Trash2, Undo2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Notice, PageHeader, Panel, Spinner } from "@/components/ui/misc";
import { buildingFromSketch } from "@/lib/geometry/building";
import { attachConstructionForms, compileConstruction } from "@/lib/vision/construction";
import { applyAlternative } from "@/lib/vision/develop";
import { DesignBrief } from "./design-brief";
import { DesignCheck } from "./design-check";
import { roomFromDimensions } from "@/lib/geometry/room";
import type { StructuralEvidence } from "@/lib/image-processing/structural-plan";
import { compilePrompt, manualDesignSpec } from "@/lib/vision/compiler";
import { answerTexts, askedQuestionsFor, externalWallThicknessFact, factsFromPlanAnswers, sketchWithAnswers, uniformStoreyHeightFact } from "@/lib/vision/answers";
import { DELIVERABLES, DELIVERY_PROFILES, automaticPlanStyle, intendedDeliverables, isSheetDeliverable, sheetPaperFromInstruction, unseenGeometryNote, type Deliverable } from "@/lib/vision/deliverables";
import { buildVisionPlan } from "@/lib/vision/plan";
import { planRendering, RENDER_METHODS } from "@/lib/vision/render-method";
import { validateGeometry } from "@/lib/geometry/validate";
import { carryConfirmed, commit, createHistory, redo, sameModel, undo, type History } from "@/lib/model/canonical";
import { applyCorrection } from "@/lib/model/correction";
import type { AnalyzeRequest, ResolveRequest, VerifyRequest } from "@/lib/vision/requests";
import { AnswerValue, Answers, Geometry, ImageKind, MAX_SOURCES, TaskMode, TASK_MODE_LABELS, type Analysis, type DesignSpec, type SpecFact, type VerificationReport } from "@/lib/vision/schemas";
import { deleteVisionSession, removeVisionAsset, saveReviewedProjectModel, saveVisionReport } from "./actions";
import { downloadFile, encodeVisionImage, inspectVisionImage, loadVisionImage, REQUEST_IMAGE_BUDGET, saveVisionImage, visionRequest } from "./browser";
import { BuildingPanel } from "./building-panel";
import { SketchModelPanel } from "./sketch-model-panel";
import { ArchitecturalAgent } from "./architectural-agent";
import type { AgentSummary } from "@/lib/agent/summary";
import { ChangeAssistant, type PickedPoint } from "./change-assistant";
import { ModelCheck } from "./model-check";
import { RevisionHistory } from "./revision-history";
import { applySketchModel, buildSketchModel } from "@/lib/vision/sketch-model";
import { findDuplicates, type DuplicateMatch } from "@/lib/image-processing/sketch";
import { fingerprintReference } from "@/lib/image-processing/structural";
import type { PreparedAsset } from "./prepare/prepare-panel";
import { PromptDelivery } from "./prompt-delivery";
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
const PascalPreview = dynamic(() => import("./pascal/pascal-preview").then((module) => module.PascalPreview), { ssr: false });
const LayoutReview = dynamic(() => import("./layout-review").then((module) => module.LayoutReview), { ssr: false });
const emptyAnnotations: NonNullable<VisionInput["state"]["annotations"]> = [];
const emptyTransforms: NonNullable<VisionInput["state"]["transforms"]> = [];

const imageTypes = { floor_plan: "Floor plan", site_plan: "Site plan", elevation: "Elevation", section: "Section", hand_sketch: "Hand sketch", concept_sketch: "Concept sketch", interior_photo: "Interior photograph", exterior_photo: "Exterior photograph", model_screenshot: "Model screenshot", render: "Render", furniture_sketch: "Furniture sketch", landscape_layout: "Landscape drawing", material_reference: "Material sample", colour_reference: "Colour sample", other: "Other or unknown" } as const;

function StudioDetails({ title, children, open, lazy }: { title: string; children: ReactNode; open?: boolean; lazy?: boolean }) {
  const [expanded, setExpanded] = useState(Boolean(open));
  return (
    <details className="group min-w-0 rounded-lg border border-line bg-raised" open={open} onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium text-ink">
        {title}<ChevronDown className="size-4 text-ink-muted transition-transform duration-200 ease-[var(--ease-out)] group-open:rotate-180" aria-hidden />
      </summary>
      {(!lazy || expanded) && <div className="grid min-w-0 gap-3 border-t border-line p-3">{children}</div>}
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
      <p className="text-sm text-ink-muted">Use confirmed dimensions to make a simple rectangular room. The lengths are measured between wall centrelines.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {([["length", "Length"], ["width", "Width"], ["height", "Height"], ["thickness", "Wall thickness"]] as const).map(([name, label]) =>
          <Field key={name} label={`${label} (m)`}>{(inputId) => <Input id={inputId} name={name} type="number" step="any" min="0.001" max="1000" required />}</Field>
        )}
      </div>
      {message ? <Notice tone="danger">{message}</Notice> : null}
      <Button type="submit" className="justify-self-start">Create room</Button>
    </form>
  );
}

export function VisionStudio({ id, ownerId, initial, updatedAt, assets: initialAssets, projects, projectFacts, aiAvailable, analysisAvailable, analysisProvider, aiBlocked, agentSummary, agentReady, agentBlockedReason, versions, initialReport, reportHistory, sharedModel }: {
  id: string;
  ownerId: string;
  initial: VisionInput;
  updatedAt: string;
  assets: VisionAsset[];
  projects: { id: string; name: string }[];
  projectFacts: SpecFact[];
  aiAvailable: boolean;
  agentSummary: AgentSummary;
  agentReady: boolean;
  agentBlockedReason: string | null;
  analysisAvailable: boolean;
  analysisProvider: "openai" | "gemini";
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
  const [changeSelection, setChangeSelection] = useState<string[]>([]);
  const [pickedPoint, setPickedPoint] = useState<PickedPoint>();
  const [projectModel, setProjectModel] = useState(sharedModel);
  const [evidence, setEvidence] = useState<StructuralEvidence>();
  const [shareEvidence, setShareEvidence] = useState(false);
  const [openAiConsent, setOpenAiConsent] = useState(false);
  const [manualKind, setManualKind] = useState<Analysis["imageKind"]>();
  const [taste, setTaste] = useState<NonNullable<DesignSpec["tasteProfile"]> | "">(initial.state.spec?.tasteProfile ?? "");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [report, setReport] = useState(initialReport);
  const [history, setHistory] = useState(reportHistory);
  const [verifyOpen, setVerifyOpen] = useState(Boolean(initialReport));
  const [verificationPrompt, setVerificationPrompt] = useState<string>();
  // Undo and redo over the canonical model. Kept for this page visit; the saved model itself is in the session.
  const [modelLog, setModelLog] = useState<History | null>(null);
  const [viewer, setViewer] = useState<"three" | "pascal">("three");
  const [pascalError, setPascalError] = useState("");
  const onPascalError = useCallback((message: string) => setPascalError(message), []);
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
  const sheet = deliverables.find(isSheetDeliverable) ?? (state.geometry || projectModel?.geometry ? "competition_sheet" : undefined);
  const sheetPaper = sheet ? sheetPaperFromInstruction(draft.instruction) : null;
  const mode = draft.mode === "custom" && deliverables.includes("rendered_floor_plan") ? "render_floor_plan" : draft.mode;
  const kind = manualKind ?? analysis?.imageKind ?? (draft.mode === "render_floor_plan" || /\b(?:this|the attached|my) floor plan\b/i.test(draft.instruction)
    ? "floor_plan" : /\b(?:this|the attached|my) site plan\b/i.test(draft.instruction) ? "site_plan" : "other");
  const planStyle = automaticPlanStyle(draft.instruction, deliverables, kind);
  const geometryNote = unseenGeometryNote(deliverables, kind);
  const annotations = state.annotations ?? emptyAnnotations;
  const answers: Answers = useMemo(() => state.answers ?? {}, [state.answers]);
  const project = projects.find((p) => p.id === draft.projectId);
  const target = state.target ?? "chatgpt";
  const spec = state.spec;
  // The planner's reading of the request and references. One plan, shared by the questions and the build step.
  const plan = useMemo(() => analysis ? buildVisionPlan({
    instruction: draft.instruction, analysis, imageCount: sources.length, facts: projectFacts, answers: answerTexts(answers),
  }) : null, [analysis, draft.instruction, sources.length, projectFacts, answers]);
  // Plan outlines read from the drawings become a building model; aspect ratios place them in plan.
  const aspectKey = sources.map((asset) => asset.width && asset.height ? asset.width / asset.height : 4 / 3).join(",");
  // Confirmed answers and project facts shape the reconstruction (the storey height), so it reacts to them.
  const confirmedFacts = useMemo(() => {
    const thickness = externalWallThicknessFact(draft.instruction);
    const height = uniformStoreyHeightFact(draft.instruction);
    const facts = [...projectFacts, ...(thickness ? [thickness] : []), ...(height ? [height] : [])];
    return analysis ? [...facts, ...factsFromPlanAnswers(askedQuestionsFor(analysis, projectFacts, answers, draft.instruction), answers, projectFacts)] : facts;
  }, [analysis, projectFacts, answers, draft.instruction]);
  const explicitlyNonPlan = analysis && ["exterior_photo", "interior_photo", "render", "model_screenshot", "section", "elevation"].includes(analysis.imageKind)
    && !analysis.sources?.some((source) => source.view === "plan") && !state.sketchModel?.layouts?.length;
  const building = useMemo(() => state.sketchModel && !explicitlyNonPlan
    ? buildingFromSketch(sketchWithAnswers(state.sketchModel, confirmedFacts), aspectKey.split(",").map(Number)) : null,
    [state.sketchModel, explicitlyNonPlan, aspectKey, confirmedFacts]);
  // A plan's alternatives are compiled from the same plan: choosing one makes no request.
  const [option, setOption] = useState<number | null>(null);
  const construction = useMemo(() => {
    const proposed = analysis?.construction && option !== null ? applyAlternative(analysis.construction, option) : analysis?.construction;
    if (!proposed) return null;
    if (building?.geometry) return proposed.forms?.length || proposed.components?.length || proposed.concepts?.length || proposed.masses?.length || proposed.programs?.instances.length
      ? attachConstructionForms(building, proposed, sources.length) : null;
    return compileConstruction(proposed, sources.length, confirmedFacts);
  }, [analysis?.construction, option, building, confirmedFacts, sources.length]);
  const modelCandidate = construction?.geometry ?? building?.geometry;
  // The canonical model is the only geometry the viewers draw. A sketch outline becomes canonical only on Build.
  const canonical = state.geometry ?? projectModel?.geometry ?? null;
  // Compared by value: after a reload the session's model and the project's are separate objects (and the database
  // reorders keys and adds the revision number), so identity alone always offered "Save to project" again.
  const savedToProject = useMemo(() => Boolean(canonical && projectModel)
    && sameModel(canonical!, projectModel!.geometry), [canonical, projectModel]);
  // More references can refine a built concept model; offered only when the refinement would change it.
  const refinable = useMemo(() => {
    if (!canonical || !construction?.geometry || state.sketchModel?.layouts?.length) return false;
    const refined = carryConfirmed(canonical, construction.geometry);
    return !refined.ok || !sameModel(canonical, refined.model);
  }, [canonical, construction, state.sketchModel]);
  const log = canonical ? (modelLog && modelLog.present === canonical ? modelLog : createHistory(canonical)) : null;
  const compiled = spec && compilePrompt(spec, target);
  const rendering = planRendering({
    deliverables, imageKind: kind, planStyleAvailable: Boolean(planStyle),
    geometryReady: Boolean(canonical && validateGeometry(canonical).ok),
  });

  const updateState = (patch: Partial<VisionInput["state"]>) =>
    update((current) => ({ ...current, state: { ...current.state, ...patch } }));

  function setAnswer(questionId: string, value: AnswerValue | undefined) {
    const next: Answers = value === undefined
      ? Object.fromEntries(Object.entries(answers).filter(([key]) => key !== questionId))
      : { ...answers, [questionId]: value };
    // The answer is parsed on the way in, so a malformed value is never stored.
    const parsed = AnswerValue.safeParse(value);
    if (value !== undefined && !parsed.success) return;
    updateState({ answers: next, spec: undefined });
  }

  function changeInstruction(instruction: string) {
    setOpenAiConsent(false);
    // Answers describe the building, not the wording, so they stay; only the reading and the brief are redone.
    update((current) => ({
      ...current, instruction, stage: "input", state: {
        ...current.state, analysis: undefined, spec: undefined,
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
    setOpenAiConsent(false);
    setPrepared([]);
    setEvidence(undefined);
    setGeometryCapture(undefined);
    update((current) => ({
      ...current, stage: "input", state: {
        target: current.state.target, deliverableOverride: current.state.deliverableOverride, geometry: current.state.geometry,
        answers: current.state.answers,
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
    void run("Understanding your references…", async (signal) => {
      if (!draft.instruction.trim()) throw new Error("Describe the architectural idea or change you want.");
      if (analysisProvider === "openai" && !openAiConsent) throw new Error("Confirm that the request and drawings may be sent to OpenAI.");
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
        ...(analysisProvider === "openai" && openAiConsent ? { openAiConsent: true } : {}),
        deliverableOverride: state.deliverableOverride,
      };
      const result = await visionRequest<Analysis>("analyze", request, signal).catch((reason: unknown) => {
        if (signal.aborted) throw reason;
        const message = reason instanceof Error ? reason.message : "The analysis could not be completed.";
        throw new Error(`${message} Your references and instruction are kept: try again.`);
      });
      update((current) => ({
        ...current, stage: "clarify",
        state: {
          ...current.state, analysis: result, sketchModel: buildSketchModel(result) ?? undefined,
          annotations: [...proposedAnnotations(result), ...annotations.filter((item) => item.id.startsWith("text-"))],
          spec: undefined,
        },
      }));
      setHint("Understood. Answer what is asked, then build the model.");
    });
  }

  function buildModelFromDrawings() {
    const next = modelCandidate;
    if (!next) return;
    const parsed = Geometry.safeParse(next);
    if (!parsed.success || !validateGeometry(next).ok) {
      setHint("Some walls or floor outlines need correction in the plan before Studio can build the model.");
      return;
    }
    // A rebuild from more references refines the model: confirmed elements stay as the user confirmed them.
    const refined = canonical ? carryConfirmed(canonical, parsed.data) : null;
    if (refined && !refined.ok) {
      setHint(`The rebuilt model conflicts with confirmed elements: ${refined.message}`);
      return;
    }
    const lostNote = refined?.lost.length ? ` Confirmed elements it no longer contains: ${refined.lost.join(", ")}. Saving will ask before removing them.` : "";
    if (canonical && !window.confirm(`Rebuild the model from the reviewed plan? Unconfirmed edits are replaced; confirmed elements are kept.${lostNote} You can undo the rebuild.`)) return;
    changeModel(refined?.model ?? parsed.data);
    updateState({ spec: undefined });
    setHint((construction?.geometry ? "Concept model built from the references." : "Model built from the drawings.")
      + (refined?.kept.length ? ` ${refined.kept.length} confirmed element${refined.kept.length === 1 ? "" : "s"} kept.` : ""));
  }

  function changeModel(next: Geometry) {
    setGeometryCapture(undefined);
    setModelLog(log ? commit(log, next) : createHistory(next));
    updateState({ geometry: next });
  }

  function undoModel() {
    if (!log?.past.length) return;
    const next = undo(log);
    setModelLog(next);
    updateState({ geometry: next.present });
  }

  function redoModel() {
    if (!log?.future.length) return;
    const next = redo(log);
    setModelLog(next);
    updateState({ geometry: next.present });
  }

  function buildPrompt(useAi: boolean) {
    void run(useAi ? "Writing the rendering brief…" : "Compiling the rendering brief…", async (signal) => {
      if (!draft.instruction.trim()) throw new Error("Describe the change you want before building a prompt.");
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
    if (!canonical || !project) return;
    const question = projectModel ? "Replace the reviewed model used by new Vision sessions for this project?"
      : "Save this model as the reviewed geometry for other Vision sessions in this project?";
    if (!window.confirm(question)) return;
    void run("Saving the reviewed model…", async () => {
      let saved = await saveReviewedProjectModel(id, canonical, projectModel?.updatedAt);
      const lost = saved.ok ? [] : saved.lost ?? [];
      if (lost.length > 0 && window.confirm(`This replaces confirmed architecture (${lost.join(", ")}). Remove it from the reviewed model?`)) {
        saved = await saveReviewedProjectModel(id, canonical, projectModel?.updatedAt, lost);
      }
      if (!saved.ok) throw new Error(saved.message);
      setProjectModel({ geometry: canonical, updatedAt: saved.updatedAt });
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

  // The steps the page offers, in order. Used by the phone's next-step bar.
  const nextStep = !sources.length && !draft.instruction.trim() ? "upload"
    : !draft.instruction.trim() ? "describe"
    : !analysis && analysisAvailable ? "analyse"
    : analysis && !canonical && modelCandidate ? "build"
    : compiled ? "prompt"
    : "brief";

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

      {/* The entry: references, one instruction, one action. */}
      <Panel className="min-w-0">
        <div className="grid gap-5 p-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:p-5">
          <div className="grid min-w-0 content-start gap-3">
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
                <p className="text-sm font-medium text-ink">{failed ? "Could not load the preview" : primary ? "Loading your reference…" : "Add plans, elevations or photographs"}</p>
                <p className="text-xs text-ink-muted">{primary ? "Your references stay in private storage." : "PNG, JPEG or WebP · up to 25 MB each"}</p>
              </div>
            )}
            {sources.length ? <ul className="divide-y divide-line rounded-md border border-line">
              {sources.map((asset, index) => <li key={asset.id} className="flex min-h-11 items-center gap-2 px-3 py-1 text-sm">
                <span className="min-w-0 grow break-all">{asset.name}</span>
                {index === 0 ? <span className="text-xs text-ink-muted">Main</span> : null}
                {duplicates.filter((match) => match.index === index).map((match) => (
                  <span key={match.of} className="text-xs text-clay">
                    {match.verdict === "same_drawing" ? `Same drawing as ${match.of + 1}` : `Similar to ${match.of + 1}`}
                  </span>
                ))}
                <Button size="icon-sm" variant="ghost" disabled={Boolean(pending)} aria-label={`Remove ${asset.name}`} onClick={() => removeSource(asset)}><Trash2 aria-hidden /></Button>
              </li>)}
            </ul> : null}
            <Button disabled={Boolean(pending) || sources.length >= MAX_SOURCES} className="justify-self-start" onClick={() => sourceInput.current?.click()}><Upload aria-hidden /> {sources.length ? "Add another" : "Upload"}</Button>
          </div>

          <div className="grid min-w-0 content-start gap-4">
            <Field label="What do you want?" hint="Describe the result, and anything that must stay as it is.">
              {(fieldId, hintId) => <Textarea id={fieldId} aria-describedby={hintId} className="min-h-32 resize-y scroll-mt-24" data-instruction
                placeholder="Model this building as drawn. Keep the window positions."
                value={draft.instruction} maxLength={4000} disabled={Boolean(pending)} onChange={(e) => changeInstruction(e.target.value)} />}
            </Field>
            {deliverables.length ? <p className="text-sm text-ink-muted" aria-live="polite">
              {deliverables.map((type) => DELIVERY_PROFILES[type].label).join(" · ")}
            </p> : null}
            {geometryNote && !analysis?.limitations.includes(geometryNote) ? <Notice>{geometryNote}</Notice> : null}
            {analysisAvailable ? (
              <>
                {!analysis && (analysisProvider === "openai" ? <label className="flex items-start gap-2 text-sm text-ink-muted">
                  <input type="checkbox" checked={openAiConsent} onChange={(event) => setOpenAiConsent(event.target.checked)} />
                  I agree to send this request, project facts and reference drawings to OpenAI for analysis.
                </label> : <p className="text-xs text-ink-muted">Understanding sends your request and any references to Google Gemini under your AI privacy settings.</p>)}
                <Button variant="primary" disabled={Boolean(pending) || !draft.instruction.trim() || (!analysis && analysisProvider === "openai" && !openAiConsent)} className="justify-self-start" onClick={() => analysis ? buildPrompt(false) : analyze()}>
                  <ScanLine aria-hidden />{analysis ? "Update the brief" : sources.length ? "Understand the references" : "Understand the brief"}
                </Button>
              </>
            ) : (
              <Notice tone="warn" title="The references will not be read">
                {aiBlocked === "server" ? "Reading drawings is not configured on this server. "
                  : aiBlocked === "consent" ? "Reading drawings needs your consent in AI settings. "
                  : "Reading drawings is turned off in your AI settings. "}
                A brief built now contains only your request and what you mark yourself.{" "}
                {aiBlocked !== "server" ? <Link href="/app/settings" className="font-medium text-accent underline">Open AI settings</Link> : null}
              </Notice>
            )}
          </div>
        </div>

        <div className="border-t border-line p-4 md:px-5">
          <StudioDetails title="Advanced settings">
            <Field label="Output">{(fieldId) => <Select id={fieldId} value={state.deliverableOverride ?? ""} disabled={Boolean(pending)}
              onChange={(event) => {
                const override = event.target.value as Deliverable | "";
                updateState({ deliverableOverride: override || undefined, analysis: undefined, spec: undefined });
              }}>
              <option value="">Detect from request</option>
              {DELIVERABLES.map((type) => <option key={type} value={type}>{DELIVERY_PROFILES[type].label}</option>)}
            </Select>}</Field>
            <Field label="Workflow">{(fieldId) => <Select id={fieldId} value={draft.mode} disabled={Boolean(pending)} onChange={(e) => {
              const mode = TaskMode.parse(e.target.value);
              update((current) => ({ ...current, mode, state: { ...current.state, analysis: undefined, spec: undefined } }));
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
            <Field label="Session name">{(fieldId) => <Input id={fieldId} value={draft.title} maxLength={160} onChange={(e) => update((current) => ({ ...current, title: e.target.value }))} />}</Field>
            {analysisAvailable ? <label className="flex items-start gap-2 text-sm text-ink-muted">
              <input type="checkbox" className="mt-1 size-4" checked={shareEvidence} onChange={(e) => setShareEvidence(e.target.checked)} />
              Include prepared reference details when understanding the references.
            </label> : null}
            {deliverables.length ? <RenderingApproach plan={rendering} /> : null}
            {reference && primary ? <StudioDetails title="Prepare reference images">
              <PreparePanel key={primary.id} imageUrl={reference.url} width={primary.width ?? 640}
                height={primary.height ?? 480} imageBlob={reference.blob} imageKind={kind} mode={mode}
                planStyle={planStyle} planMaterials={spec?.scene.materials}
                transforms={state.transforms ?? emptyTransforms} annotations={annotations}
                onTransformsChange={(transforms) => updateState({ transforms })}
                onAssets={setPrepared} onEvidence={setEvidence} />
            </StudioDetails> : null}
          </StudioDetails>
        </div>
      </Panel>

      {pending ? <div className="mt-4 flex items-center gap-3 text-sm text-ink-muted" role="status"><Spinner />{pending}{pending.startsWith("Understanding") || pending.startsWith("Writing") || pending.startsWith("Comparing") ? <Button variant="ghost" size="sm" onClick={() => abort.current?.abort()}>Cancel</Button> : null}</div> : null}
      {error ? <Notice tone="danger" className="mt-4">{error}</Notice> : null}
      {hint ? <div className="mt-3 flex items-center gap-2 text-sm text-accent" role="status"><Check aria-hidden className="size-4" />{hint}</div> : null}

      {/* The conversation: each step appears when it becomes relevant. */}
      <div className="mt-6 grid gap-6">
        <ArchitecturalAgent
          key={id}
          sessionId={id}
          initialSummary={agentSummary}
          aiReady={agentReady}
          aiBlockedReason={agentBlockedReason}
          defaultBrief={draft.instruction}
          onGeometry={changeModel}
        />
        {analysis && plan ? (
          <section aria-labelledby="step-understand" className="grid gap-4">
            <h2 id="step-understand" className="font-display text-xl text-ink">Understanding</h2>
            <p className="text-sm text-ink">{analysis.designIntent}</p>
            <p className="text-xs text-ink-muted">{imageTypes[analysis.imageKind]}{sources.length > 1 ? ` · ${sources.length} references of one building` : ""}</p>
            <PlanPanel plan={plan} answers={answers} onAnswer={setAnswer}
              onDelegate={(ids) => updateState({ answers: { ...answers, ...Object.fromEntries(ids.map((key) => [key, { kind: "decide" as const }])) }, spec: undefined })} />
            {analysis.conflicts.length || analysis.limitations.length || analysis.uncertainDimensions.length || analysis.missingInformation.length || analysis.elements.some((element) => element.uncertainty?.level === "high" || element.uncertainty?.level === "medium") ? <StudioDetails title="Uncertainties">
              <ul className="list-disc space-y-1 pl-5 text-sm text-ink-muted">
                {analysis.conflicts.map((item, index) => <li key={`conflict-${index}`}>{item.description}</li>)}
                {analysis.uncertainDimensions.map((item, index) => <li key={`dimension-${index}`}>{item.label} · {item.reason}</li>)}
                {analysis.limitations.map((item, index) => <li key={`limit-${index}`}>{item}</li>)}
                {analysis.missingInformation.map((item, index) => <li key={`missing-${index}`}>{item}</li>)}
                {analysis.elements.filter((element) => element.uncertainty?.level === "high").map((element) => <li key={`uncertain-${element.id}`}>{element.label} · {element.uncertainty?.reason}</li>)}
                {analysis.elements.some((element) => element.uncertainty?.level === "medium") ? <li key="uncertain-medium">{analysis.elements.filter((element) => element.uncertainty?.level === "medium").length} elements are traced from the drawing; their sizes are not checked against a printed dimension.</li> : null}
              </ul>
            </StudioDetails> : null}
          </section>
        ) : null}

        {(analysis || canonical || state.sketchModel || reference) ? (
          <section aria-labelledby="step-model" className="grid gap-4">
            <h2 id="step-model" className="font-display text-xl text-ink">The model</h2>
            {canonical ? (
              <>
                <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Model changes">
                  <Button size="sm" variant="secondary" disabled={!log?.past.length || Boolean(pending)} onClick={undoModel}><Undo2 aria-hidden />Undo</Button>
                  <Button size="sm" variant="secondary" disabled={!log?.future.length || Boolean(pending)} onClick={redoModel}><Redo2 aria-hidden />Redo</Button>
                  {project && !savedToProject ? <Button size="sm" disabled={Boolean(pending)} onClick={shareReviewedGeometry}>Save to project</Button> : null}
                  {savedToProject ? <span className="text-xs text-ink-muted">Saved to the project</span> : null}
                  <Button size="sm" variant="secondary" disabled={Boolean(pending)} onClick={() => void run("Exporting the 3D model…", async (signal) => {
                    const { exportModelGlb } = await import("./export/model");
                    const file = await exportModelGlb(canonical, { materialLibrary: "/materials" });
                    if (!signal.aborted) downloadFile(file, "studio-building.glb");
                  })}>Export 3D model (GLB)</Button>
                  <Button size="sm" variant="ghost" onClick={() => downloadFile(
                    new Blob([JSON.stringify(canonical, null, 2)], { type: "application/json" }), "studio-building.json",
                  )}>Download editable model data</Button>
                </div>
                <div role="tablist" aria-label="Viewer" className="flex flex-wrap gap-2">
                  <Button role="tab" size="sm" variant={viewer === "three" ? "primary" : "secondary"} aria-selected={viewer === "three"} onClick={() => setViewer("three")}>3D studio</Button>
                  <Button role="tab" size="sm" variant={viewer === "pascal" ? "primary" : "secondary"} aria-selected={viewer === "pascal"} onClick={() => setViewer("pascal")}>Pascal preview</Button>
                </div>
                {viewer === "three" ? <GeometryStudio geometry={canonical} recommendationKey={draft.instruction}
                  recommendedView={deliverables.map((type) => DELIVERY_PROFILES[type].view).find(Boolean) ?? "perspective"}
                  onChange={changeModel} onCapture={setGeometryCapture}
                  selectedFormId={changeSelection.length === 1 ? changeSelection[0] : undefined}
                  onSelectElement={(id, extend, point) => {
                    setPickedPoint(id && point ? { elementId: id, coordinates: point } : undefined);
                    setChangeSelection((current) => {
                      if (!id) return [];
                      if (!extend) return [id];
                      return current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(0, 12);
                    });
                  }}
                  comparisons={analysis ? sources.map((asset, index) => {
                    const source = analysis.sources?.find((item) => item.imageIndex === index);
                    const side = source?.side ?? canonical.facades?.find((item) => item.source === index)?.side;
                    return { asset, source: index, view: source?.view === "plan" ? "top" : source?.view === "axonometric" ? "axonometric" : side ?? undefined };
                  }) : undefined}
                  savedRenders={assets.filter((asset) => asset.role === "render")}
                  onSaveRender={async (blob) => {
                    const file = new File([blob], `studio-still-render-${Date.now()}.png`, { type: "image/png" });
                    const saved = await saveVisionImage(ownerId, id, file, "render");
                    setAssets((current) => [...current, saved]);
                  }} /> : pascalError ? (
                  <Notice tone="warn" title="Pascal's viewer is not available on this device">
                    {pascalError} The 3D studio shows the same model.
                  </Notice>
                ) : <PascalPreview geometry={canonical} onError={onPascalError} />}
              </>
            ) : state.sketchModel && !modelCandidate ? (
              <Notice>No outline could be placed in plan yet, so there is no model. Correct the sketch model below, or describe the building’s size.</Notice>
            ) : null}

            {canonical && aiAvailable ? <ChangeAssistant sessionId={id} model={canonical} selection={changeSelection} pickedPoint={pickedPoint}
              onSelectionChange={(ids) => { setPickedPoint(undefined); setChangeSelection(ids); }}
              onApply={(next, summary) => { changeModel(next); setHint(summary); }} /> : null}
            {canonical ? <DesignCheck model={canonical} onSelect={setChangeSelection}
              onApply={(next, summary) => { changeModel(next); setHint(summary); }} /> : null}
            {canonical && state.sketchModel ? <ModelCheck sessionId={id} model={canonical} sketch={state.sketchModel}
              aspect={Number(aspectKey.split(",")[0]) || 4 / 3}
              imageUrl={reference && primary && reference.id === primary.id ? reference.url : undefined}
              imageWidth={primary?.width ?? 640} imageHeight={primary?.height ?? 480}
              onApply={(next, summary) => { changeModel(next); setHint(summary); }} /> : null}
            {canonical && project && projectModel ? <RevisionHistory projectId={project.id} current={{ updatedAt: projectModel.updatedAt }}
              onRestore={(geometry, updatedAt) => {
                changeModel(geometry);
                setProjectModel({ geometry, updatedAt });
                setHint("Earlier version restored and saved as the reviewed model.");
              }} /> : null}
            {canonical ? <CorrectionForm model={canonical} onApply={(next, summary) => { changeModel(next); setHint(summary); }} /> : null}

            {state.sketchModel?.layouts?.length ? (
              <>
                <LayoutReview model={state.sketchModel} sources={sources} onChange={(sketchModel) => updateState({ sketchModel, spec: undefined })} />
                {canonical && building?.geometry ? <Button variant="secondary" className="justify-self-start" onClick={buildModelFromDrawings}>Rebuild from reviewed plan</Button> : null}
              </>
            ) : null}
            {canonical && !building?.geometry && analysis?.construction && (analysis.construction.design || analysis.construction.alternatives?.length) ? (
              <StudioDetails title="Design completion plan">
                <DesignBrief plan={analysis.construction} option={option} onOption={setOption} />
              </StudioDetails>
            ) : null}
            {refinable ? (
              <Button variant="secondary" className="justify-self-start" onClick={buildModelFromDrawings}>
                {option !== null ? "Use this option" : "Refine from references"}
              </Button>
            ) : null}
            {!canonical && modelCandidate ? (
              <div className="grid gap-3 rounded-lg border border-line bg-raised p-4">
                <p className="text-sm text-ink">
                  {construction?.geometry
                    ? building?.geometry ? "Build the reviewed plan with registered architectural additions."
                      : "Build an editable concept from the references. Unseen parts and unmeasured dimensions are estimates."
                    : `The outlines in the drawings can become a model.${plan && !plan.ready ? " Some parts are still missing, so the model will show estimates." : ""}`}
                </p>
                {!building?.geometry && analysis?.construction ? <DesignBrief plan={analysis.construction} option={option} onOption={setOption} /> : null}
                {construction?.geometry && analysis?.construction?.assumptions.length ? (
                  <StudioDetails title="Review construction assumptions">
                    <ul className="list-disc pl-5 text-sm text-ink-muted">
                      {analysis.construction.assumptions.map((assumption, index) => <li key={index}>{assumption}</li>)}
                    </ul>
                  </StudioDetails>
                ) : null}
                <Button variant="primary" disabled={Boolean(pending)} className="justify-self-start" onClick={buildModelFromDrawings}>Build the model</Button>
              </div>
            ) : null}
            {construction && !construction.geometry ? (
              <Notice>{building?.geometry ? "The reviewed plan is available. The proposed additions need review."
                : "The construction plan needs review before Studio can build it."} {construction.issues[0]}</Notice>
            ) : null}
            {!canonical && !modelCandidate && (!state.sketchModel || construction) && analysis ? (
              <div className="grid gap-3 rounded-lg border border-line bg-raised p-4">
                <p className="text-sm text-ink">Enter the size of the building to start a model.</p>
                <RoomSetup onCreate={(value) => { setModelLog(createHistory(value)); updateState({ geometry: value }); }} />
              </div>
            ) : null}

            {state.sketchModel || reference ? <StudioDetails title="Edit the sketch and regions">
              {reference && primary ? <ConstraintEditor key={primary.id} imageUrl={reference.url} width={primary.width ?? 640} height={primary.height ?? 480}
                elements={analysis?.elements} annotations={annotations.filter((item) => item.points.some(([x, y]) => x || y))}
                onChange={(items) => updateState({ annotations: [...annotations.filter((item) => !item.points.some(([x, y]) => x || y)), ...items], spec: undefined })} />
                : null}
              {analysis ? <Scope key={analysis.designIntent} analysis={analysis} annotations={annotations} onChange={(items) => updateState({ annotations: items, spec: undefined })} /> : null}
              {state.sketchModel ? <SketchModelPanel model={state.sketchModel} onChange={(sketchModel) => updateState({ sketchModel, spec: undefined })}
                sources={sources.map((asset, index) => ({ index, name: `Reference ${index + 1}`, url: (reference?.id === asset.id ? reference.url : asset.url) ?? undefined }))} /> : null}
              {building && state.sketchModel ? <BuildingPanel model={state.sketchModel} report={building.report} onChange={(sketchModel) => updateState({ sketchModel, spec: undefined })} /> : null}
            </StudioDetails> : null}
          </section>
        ) : null}

        {(analysis || spec || draft.instruction.trim() || canonical) ? (
          <section aria-labelledby="step-export" className="grid gap-4">
            <h2 id="step-export" className="font-display text-xl text-ink">Brief and export</h2>
            {!spec ? <div className="flex flex-wrap gap-2">
              {aiAvailable && analysis ? <Button variant="primary" disabled={Boolean(pending)} onClick={() => buildPrompt(true)}>Write the brief <ArrowRight aria-hidden /></Button> : null}
              <Button variant={aiAvailable && analysis ? "secondary" : "primary"} disabled={Boolean(pending) || !draft.instruction.trim()} onClick={() => buildPrompt(false)}>Build the brief from my request <ArrowRight aria-hidden /></Button>
            </div> : null}
            {compiled && spec && !analysis && !state.sketchModel ? <Notice title="Built without reading the references">
              This brief contains your request and what you marked yourself. Nothing was read from the drawings.
            </Notice> : null}
            {compiled && spec ? <div id="vision-prompt" className="scroll-mt-20"><PromptDelivery id={id} spec={spec} prompt={compiled} initialVersions={versions}
              onTarget={(next) => updateState({ target: next })} assets={sources} prepared={prepared}
              geometryCapture={geometryCapture} analysis={analysis ?? null} answers={answers} onVerify={(prompt) => {
                setVerificationPrompt(prompt);
                setVerifyOpen(true);
              }}
              aiAvailable={aiAvailable} /></div> : null}
            {verifyOpen && spec ? <Verification key={report?.assetId ?? "new"} saved={report} asset={assets.find((asset) => asset.id === report?.assetId)}
              canVerify={aiAvailable && Boolean(primary && compiled)} busy={Boolean(pending)} onVerify={verify}
              spec={spec} prompt={verificationPrompt ?? compiled?.detailed ?? ""} history={history} /> : null}
            {sheet ? <StudioDetails title="Presentation sheet" lazy>
              <SheetStudio key={sheet} projectTitle={project?.name ?? draft.title} kind={sheet} spec={spec} geometry={canonical}
                initialSize={sheetPaper?.size} initialOrientation={sheetPaper?.orientation}
                initialDraft={state.sheetDraft} onDraftChange={(sheetDraft) => updateState({ sheetDraft })}
                onUploadImage={async (file) => {
                  const saved = await saveVisionImage(ownerId, id, file, "reference");
                  setAssets((current) => [...current, saved]);
                  return saved;
                }}
                confirmedFacts={[...projectFacts, ...(analysis ? factsFromPlanAnswers(askedQuestionsFor(analysis, projectFacts, answers, draft.instruction), answers, projectFacts) : [])]} assets={assets.filter((asset) => asset.role === "source" || asset.role === "reference").flatMap((asset) => {
                  const src = reference?.id === asset.id ? reference.url : asset.url;
                  return src ? [{ id: asset.id, label: asset.name, src }] : [];
                })} />
            </StudioDetails> : null}
          </section>
        ) : null}
      </div>

      <div className="mt-8">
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
        nextStep === "upload" ? { label: "Upload a reference", icon: <Upload aria-hidden />, run: () => sourceInput.current?.click() }
        : nextStep === "describe" ? { label: "Describe what you want", run: () => {
            const field = document.querySelector<HTMLTextAreaElement>("[data-instruction]");
            field?.scrollIntoView({ behavior: scrollBehaviour(), block: "center" });
            field?.focus({ preventScroll: true });
          } }
        : nextStep === "analyse" ? { label: sources.length ? "Understand the references" : "Understand the brief", icon: <ScanLine aria-hidden />, run: analyze }
        : nextStep === "build" ? { label: "Build the model", run: buildModelFromDrawings }
        : nextStep === "prompt" ? { label: "Open the brief", run: () => document.getElementById("vision-prompt")?.scrollIntoView({ behavior: scrollBehaviour() }) }
        : { label: "Build the brief", after: <ArrowRight aria-hidden />, run: () => buildPrompt(Boolean(aiAvailable && analysis)) }
      } />
    </>
  );
}

/**
 * Corrections in plain words. Walls are numbered as listed, so the user names the one they mean. A change to
 * confirmed architecture is refused until the sentence says so; nothing else in the model moves.
 */
function CorrectionForm({ model, onApply }: { model: Geometry; onApply(next: Geometry, summary: string): void }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  return (
    <div className="grid gap-3 rounded-lg border border-line bg-raised p-4">
      <StudioDetails title={`Walls (${model.walls.length})`}>
        <ol className="grid list-decimal gap-0.5 pl-5 text-xs text-ink-muted">
          {model.walls.slice(0, 60).map((item) => (
            <li key={item.id}>{item.id} · {item.height.toFixed(2)} m high{item.provenance === "confirmed" ? " · confirmed" : ""}</li>
          ))}
        </ol>
      </StudioDetails>
      <form className="grid gap-2" onSubmit={(event) => {
        event.preventDefault();
        const result = applyCorrection(model, text);
        if (!result.ok) {
          setMessage(result.message);
          return;
        }
        setMessage("");
        setText("");
        onApply(result.model, result.summary);
      }}>
        <Field label="Correct the model" hint="Name the wall by its number and say what to change, for example “make wall 3 0.3 m higher”. Only that wall changes.">
          {(fieldId, hintId) => <Input id={fieldId} aria-describedby={hintId} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />}
        </Field>
        {message ? <Notice tone="warn">{message}</Notice> : null}
        <Button type="submit" size="sm" className="justify-self-start" disabled={!text.trim()}>Apply the correction</Button>
      </form>
    </div>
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
            {onCancel && (pending.startsWith("Understanding") || pending.startsWith("Writing") || pending.startsWith("Comparing"))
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
